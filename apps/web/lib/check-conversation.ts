import { and, asc, eq, sql } from "drizzle-orm";
import { sleep } from "workflow";

import {
  decisionJobs,
  decisionHistory,
  messages,
} from "@letterdesk/database/schema";

import { modelFor } from "./agent/models";
import { scoped } from "./db";
import { classify } from "./decisions/classify";
import {
  lockPolicy,
  metadata,
  policyFor,
  saveMetadata,
} from "./decisions/store";
import { lockThread } from "./drafts/store";
import { receivedDigest } from "./inbox/received-digest";
import { settle } from "./inbox/settlement";

export async function checkConversation(
  tenant: string,
  thread: string,
  source: string,
) {
  "use workflow";

  // A replay of this workflow keeps the same claim token.
  const plan = await assess(tenant, thread, source, crypto.randomUUID());
  if (!plan) {
    return;
  }

  await sleep(new Date(plan.deadline));
  await finish(tenant, thread, source, plan.deadline, plan.digest);
}

async function claim(
  tenant: string,
  thread: string,
  source: string,
  attempt: string,
) {
  return scoped(tenant, async (tx) => {
    await lockPolicy(tx, tenant);
    await lockThread(tx, tenant, thread);
    const [job] = await tx
      .select()
      .from(decisionJobs)
      .where(
        and(eq(decisionJobs.source, source), eq(decisionJobs.thread, thread)),
      );

    if (!job) {
      return;
    }

    const active = job.status === "running" || job.status === "queued";
    if (!active && job.status !== "scheduled") {
      return;
    }

    if (
      job.status === "running" &&
      job.attempt !== attempt &&
      job.due.getTime() > Date.now()
    ) {
      return;
    }

    const policy = await policyFor(tx);
    if (job.policy !== policy.version) {
      return;
    }

    const rows = await tx
      .select({
        id: messages.id,
        status: messages.status,
        subject: messages.subject,
        body: messages.body,
        created_at: messages.created_at,
        state: messages.autoSettlement,
      })
      .from(messages)
      .where(eq(messages.thread, thread))
      .orderBy(
        asc(messages.created_at),
        asc(sql`${messages.id} = ${source}`),
        asc(messages.id),
      );

    const current = rows.find((m) => m.id === source);
    if (!current) {
      return;
    }

    const digest = receivedDigest(
      rows.filter((m) => m.status === "received").map((m) => m.id),
    );

    const update = tx.update(decisionJobs);
    if (
      job.status === "scheduled" &&
      current.state &&
      current.state !== "checking"
    ) {
      return { resume: { deadline: current.state, digest } };
    }

    if (!active || rows.at(-1)?.id !== source || job.attempts >= 3) {
      await update
        .set({ status: "skipped" })
        .where(eq(decisionJobs.source, source));

      await tx
        .update(messages)
        .set({ autoSettlement: null })
        .where(eq(messages.id, source));

      return;
    }

    await update
      .set({
        attempt,
        due: new Date(Date.now() + 120_000),
        attempts: job.attempts + 1,
        status: "running",
      })
      .where(eq(decisionJobs.source, source));

    return {
      rows,
      policy,
      prior: await metadata(tx, thread),
      digest,
      followUp: current.state === "checking" && rows.length > 1,
    };
  });
}

async function assess(
  tenant: string,
  thread: string,
  source: string,
  attempt: string,
) {
  "use step";

  const snapshot = await claim(tenant, thread, source, attempt);
  if (!snapshot) {
    return;
  }

  if (snapshot.resume) {
    return snapshot.resume;
  }

  const { policy, prior, rows, followUp, digest } = snapshot;
  const outcome = await classify(policy.config, prior.data, rows, followUp);

  return scoped(tenant, async (tx) => {
    await lockPolicy(tx, tenant);
    await lockThread(tx, tenant, thread);
    const [job] = await tx
      .select()
      .from(decisionJobs)
      .where(
        and(
          eq(decisionJobs.source, source),
          eq(decisionJobs.attempt, attempt),
          eq(decisionJobs.status, "running"),
        ),
      );

    if (!job) {
      return;
    }

    const latest = await metadata(tx, thread);
    const stale =
      prior.version !== latest.version ||
      policy.version !== (await policyFor(tx)).version;

    const deadline =
      outcome.close && !stale
        ? new Date(Date.now() + 60_000).toISOString()
        : null;

    let status = "done";
    if (stale) {
      status = "superseded";
    } else if (outcome.failed) {
      status = "failed";
    } else if (deadline) {
      status = "scheduled";
    }

    await tx
      .update(decisionJobs)
      .set({ status, due: new Date(deadline ?? Date.now()) })
      .where(eq(decisionJobs.source, source));

    if (followUp) {
      await tx
        .update(messages)
        .set({ autoSettlement: deadline })
        .where(
          and(eq(messages.id, source), eq(messages.autoSettlement, "checking")),
        );
    }

    // Job updates alone don't publish an inbox revision. Record the first
    // assessment even when no badge was assigned so clients stop loading.
    const initial = rows.length === 1 && prior.version === null;
    const changed = JSON.stringify(prior.data) !== JSON.stringify(outcome.data);
    if (!stale && (initial || (!outcome.failed && changed))) {
      const data = outcome.failed ? prior.data : outcome.data;
      await saveMetadata(tx, tenant, thread, data);
    }

    await tx.insert(decisionHistory).values({
      tenantId: tenant,
      thread,
      source,
      actor: modelFor("decision"),
      detail: {
        policy: policy.version,
        status,
        previous: prior.data,
        ...outcome,
      },
    });

    if (deadline) {
      return { deadline, digest };
    }
  });
}

async function finish(
  tenant: string,
  thread: string,
  source: string,
  deadline: string,
  digest: string,
) {
  "use step";

  await settle(tenant, thread, true, digest, { source, deadline });
}
