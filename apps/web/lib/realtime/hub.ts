import type { Redis } from "ioredis";
import type { WebSocket } from "ws";

import { transaction } from "../database";
import { connectRedis, streamKey, topic } from "./redis";
import { readVersion } from "./version";
import type { Audience } from "./version";

type Subscriber = {
  topics: Set<string>;
  authorized: () => Promise<boolean>;
  checking: boolean;
  pending: boolean;
};

async function notify(
  socket: WebSocket,
  subscriber: Subscriber,
  changed = true,
) {
  subscriber.pending ||= changed;
  if (subscriber.checking) {
    return;
  }

  subscriber.checking = true;
  try {
    if (!(await subscriber.authorized())) {
      socket.close(4001, "Session changed");

      return;
    }

    // One invalidation covers all commits during the authorization check.
    if (subscriber.pending && socket.readyState === socket.OPEN) {
      subscriber.pending = false;
      socket.send("changed");
    }
  } catch {
    socket.close(1011);
  } finally {
    subscriber.checking = false;
  }
}

// Each Fluid instance must see every event. Consumer groups would deliver
// each event to only one instance, missing sockets on the others.
export class InboxHub {
  private sockets = new Map<WebSocket, Subscriber>();
  private reader?: Redis;
  private ready?: Promise<void>;

  async join(
    socket: WebSocket,
    who: Audience,
    authorized: Subscriber["authorized"],
  ) {
    const { tenant, team } = who;
    this.sockets.set(socket, {
      topics: new Set([topic(tenant, "workspace"), topic(tenant, team)]),
      authorized,
      checking: false,
      pending: false,
    });

    socket.on("message", () => socket.close(1008));
    socket.on("error", () => socket.terminate());
    socket.once("close", () => {
      this.sockets.delete(socket);
      if (!this.sockets.size) {
        this.stop();
      }
    });

    try {
      if (!this.reader) {
        this.reader = connectRedis(true);
        this.ready = this.start(this.reader);
      }

      await this.ready;
      if (socket.readyState === socket.OPEN) {
        // The browser compares its durable Neon revision *after* subscription.
        // This also recovers changes older than the retained Redis window.
        const version = await transaction(
          tenant,
          (tx) => readVersion(tx, who),
          "snapshot",
        );

        if (socket.readyState === socket.OPEN) {
          socket.send(version);
        }
      }
    } catch {
      socket.close(1013);
    }
  }

  private stop() {
    this.reader?.disconnect();
    this.reader = undefined;
    this.ready = undefined;
  }

  private async start(reader: Redis) {
    const key = streamKey();
    const [tail] = await reader.xrevrange(key, "+", "-", "COUNT", 1);

    void this.listen(reader, key, tail?.[0] ?? "0-0").catch(() => {
      if (reader !== this.reader) {
        return;
      }

      this.stop();
      for (const socket of this.sockets.keys()) {
        socket.close(1013, "Stream unavailable");
      }
    });
  }

  private async listen(reader: Redis, key: string, cursor: string) {
    let heartbeat = Date.now();
    let lastCheck = heartbeat;
    while (this.reader === reader) {
      const result = await reader.xread(
        "COUNT",
        128,
        "BLOCK",
        10_000,
        "STREAMS",
        key,
        cursor,
      );

      if (reader !== this.reader) {
        return;
      }

      const changed = new Set<string>();
      for (const [id, fields] of result?.[0]?.[1] ?? []) {
        cursor = id;
        if (fields[0] === "topic") {
          changed.add(fields[1]);
        }
      }

      const pulse = Date.now() - heartbeat >= 9000;
      if (pulse) {
        heartbeat = Date.now();
      }

      // Workspace deletion removes the outbox itself. Recheck even quiet
      // sockets so a missed final invalidation cannot leave the inbox open.
      const recheck = Date.now() - lastCheck >= 60_000;
      if (recheck) {
        lastCheck = Date.now();
      }

      for (const [socket, subscriber] of this.sockets) {
        if (socket.readyState !== socket.OPEN) {
          continue;
        }

        if (pulse) {
          socket.send("alive");
        }

        if (subscriber.topics.intersection(changed).size) {
          void notify(socket, subscriber);
        } else if (recheck) {
          void notify(socket, subscriber, false);
        }
      }
    }
  }
}
