import type { BackgroundReport } from "src/types/BackgroundReport";
import type { JobExplanation } from "src/types/JobExplanation";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import type { Runner } from "src/utils/internal/runtime/Runner";
import { getCapacityBlockers } from "src/utils/internal/explanations/getCapacityBlockers";
import { getForegroundBlockers } from "src/utils/internal/explanations/getForegroundBlockers";
import { getInstallationBlockers } from "src/utils/internal/explanations/getInstallationBlockers";
import { getLifecycleBlockers } from "src/utils/internal/explanations/getLifecycleBlockers";
import { getNetworkBlockers } from "src/utils/internal/explanations/getNetworkBlockers";
import { getOwnerBlockers } from "src/utils/internal/explanations/getOwnerBlockers";
import { getSchedulerBlockers } from "src/utils/internal/explanations/getSchedulerBlockers";
import { getTaskBlockers } from "src/utils/internal/explanations/getTaskBlockers";
import { getTimingBlockers } from "src/utils/internal/explanations/getTimingBlockers";

type ExplainJobOptions = {
  id: string;
  task?: string;
  queue: QueueClient;
  runner: Runner;
  definitions: Map<string, TaskDefinition>;
  background: () => Promise<BackgroundReport>;
};

export const explainJob = async (
  options: ExplainJobOptions,
): Promise<JobExplanation> => {
  const session = await options.queue.ready();
  const at = options.queue.runtime.now();
  const inspected = await session.inspectJob(options.id, at, options.task);

  if (inspected === null) {
    return { status: "missing" };
  }

  const { job, owner, namespace, leases } = inspected;
  const definition = options.definitions.get(job.task.id);
  const local = options.runner.inspect(job);
  const background = await options.background();
  const desired = await session.readSchedulerIntent();
  const observed = background.status === "ready" ? background.observed : null;
  const running = job.lifecycle.state === "running" ? job.lifecycle : null;
  const lease = running?.lease ?? null;

  const valid =
    running !== null &&
    running.lease.expires > at &&
    running.cancellation === null &&
    (job.owner === null ||
      (owner?.state === "active" &&
        owner.revision === running.lease.owner?.revision));

  const blockers = [
    ...getTaskBlockers(definition, job),
    ...getOwnerBlockers(job, owner),
    ...getInstallationBlockers(namespace, options.queue.binding),
    ...getLifecycleBlockers({ job, leased: lease !== null, valid }),
    ...getTimingBlockers({ job, at, leased: lease !== null }),
    ...getCapacityBlockers({
      namespace,
      leases,
      physicalAvailable: local.physical.available,
    }),
    ...getNetworkBlockers(job),
    ...getForegroundBlockers(local.foreground),
    ...getSchedulerBlockers(desired, observed),
  ];

  for (const blocker of blockers) {
    Object.freeze(blocker);
  }

  const caveats = [
    "These observations can change before a claim",
    "Foreground and native delivery are independent opportunities",
    "No exact delivery time is known",
    "Remote effects require application idempotency",
  ];

  Object.freeze(caveats);
  Object.freeze(blockers);

  return Object.freeze({
    status: "ready",
    job: Object.freeze({
      id: job.id,
      state: job.lifecycle.state,
      task: Object.freeze({ ...job.task }),
    }),
    observed: Object.freeze({ at, revision: job.revision }),
    eligibility: Object.freeze({
      at: job.timestamps.eligible,
      expires: job.timestamps.expires,
    }),
    blockers,
    effect: Object.freeze({ ...job.effect }),
    execution: Object.freeze({
      ...local,
      lease: Object.freeze({ valid, expires: lease?.expires ?? null }),
      physical: Object.freeze(local.physical),
      foreground: Object.freeze(local.foreground),
    }),
    scheduling: Object.freeze({
      desired: Object.freeze(desired),
      observed,
    }),
    storage: Object.freeze(options.queue.describe()),
    caveats,
  });
};
