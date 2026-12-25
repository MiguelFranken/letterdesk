import { waitUntil } from "@vercel/functions";
import { ClientSessionStrandedError, SessionNotActiveError } from "eve/client";
import type { Client } from "eve/client";

type Session = ReturnType<Client["sessions"]["attach"]>;

export function retireSession(session: Session) {
  waitUntil(
    session.end({ signal: AbortSignal.timeout(5000) }).catch(() => undefined),
  );
}

export async function firstTurn(
  client: Client,
  message: string,
  idleId?: string,
) {
  if (idleId) {
    const session = client.sessions.attach(idleId);
    try {
      const delivery = await session.send(message, { idempotencyKey: "first" });

      return { session, delivery, prewarmed: true };
    } catch (error) {
      // An ambiguous transport failure may already have admitted the turn.
      // Only start over when Eve guarantees it did not accept the message.
      if (
        !SessionNotActiveError.is(error) &&
        !ClientSessionStrandedError.is(error)
      ) {
        throw error;
      }
    }
  }

  const turn = await client.sessions.create({ message });

  return { ...turn, prewarmed: false };
}
