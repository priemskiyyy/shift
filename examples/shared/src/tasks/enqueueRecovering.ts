import type { EnqueueResult, TaskDefinition } from "@priemskiyyy/shift";

/** Enqueues, and when the answer is unknown, asks once more with the same request ID: the save may have committed, and the ID recovers it instead of saving twice. Spread `recovery` into the enqueue options. */
export const enqueueRecovering = async <TDefinition extends TaskDefinition>(
  enqueue: (recovery: {
    request?: { id: string };
  }) => Promise<EnqueueResult<TDefinition>>,
): Promise<EnqueueResult<TDefinition>> => {
  const queued = await enqueue({});

  if (queued.status !== "unknown") {
    return queued;
  }

  return enqueue({ request: queued.request });
};
