import type { EnqueueArguments } from "src/types/EnqueueArguments";
import type { PreparedSubmission } from "src/types/internal/PreparedSubmission";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { withinBudget } from "src/utils/common/withinBudget";
import { VALIDATION_TIMEOUT } from "src/utils/constants/defaults";
import { IDENTITY_LIMIT } from "src/utils/constants/limits";
import { captureEnvelope } from "src/utils/internal/json/captureEnvelope";
import { fingerprint } from "src/utils/internal/json/fingerprint";
import { encodeKey } from "src/utils/internal/keys/encodeKey";
import { identitySchema } from "src/utils/internal/schema/identitySchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { submissionOptionsSchema } from "src/utils/internal/schema/submissionOptionsSchema";
import { ShiftError } from "src/utils/ShiftError";

// The runtime owns UUIDs; one that returns an unusable ID is a misconfigured host, and enqueue answers it.
const createIdentity = (queue: QueueClient) =>
  parseOption(identitySchema, queue.runtime.randomUUID(), {
    code: "INVALID_CONFIGURATION",
    message: `The runtime's randomUUID must return a well-formed ID of 1 to ${IDENTITY_LIMIT} characters.`,
  });

type PrepareSubmissionOptions<TDefinition extends TaskDefinition> = {
  id: string;
  definition: TDefinition;
  queue: QueueClient;
  arguments_: EnqueueArguments<TDefinition>;
};

export const prepareSubmission = async <TDefinition extends TaskDefinition>(
  options: PrepareSubmissionOptions<TDefinition>,
): Promise<PreparedSubmission> => {
  const { id, definition, queue, arguments_ } = options;
  const { implementation } = definition;

  queue.assertOpen();

  const noInput = definition.schemas.input === undefined;
  const input = captureEnvelope(noInput ? undefined : arguments_[0]);

  // The no-input overload moves options to the first position; the definition fixes that choice.
  const submission = parseOption(
    submissionOptionsSchema,
    (noInput ? arguments_[0] : arguments_[1]) ?? {},
    { code: "VALIDATION", message: "The enqueue options are not valid." },
  );

  const owner = submission.owner?.descriptor ?? null;

  const request = {
    id: submission.request?.id ?? createIdentity(queue),
  };

  const proposed = { id: createIdentity(queue) };
  const suppliedEffect = submission.effect?.key ?? null;

  const dedupeInput =
    submission.dedupe === undefined
      ? null
      : { key: encodeKey(submission.dedupe.key), mode: submission.dedupe.mode };

  await withinBudget(
    queue.runtime,
    implementation.validateInput(input),
    VALIDATION_TIMEOUT,
  );

  queue.assertOpen();

  if (definition.owned && owner === null) {
    throw new ShiftError({
      code: "OWNER_CONFLICT",
      message:
        "This task is owned, so enqueue() needs an owner: pass { owner } from jobs.owners.activate().",
    });
  }

  if (!definition.owned && owner !== null) {
    throw new ShiftError({
      code: "OWNER_CONFLICT",
      message:
        "This task is not owned, so enqueue() takes no owner. Declare the task with owned: true, or drop the owner option.",
    });
  }

  const task = { id, version: implementation.identity.version };
  const scope = fingerprint({ task: id, owner });
  const policy = { ...implementation.policy, priority: submission.priority };

  const envelope = fingerprint({
    task,
    owner,
    effect: suppliedEffect,
    input,
    policy,
    timing: submission.timing,
    dedupe: dedupeInput,
  });

  return {
    command: {
      job: proposed,
      task,
      submission: { scope, request: { id: request.id }, fingerprint: envelope },
      input,
      owner,
      policy,
      effect: { key: suppliedEffect ?? proposed.id },
      timing: submission.timing,
      dedupe:
        dedupeInput === null
          ? null
          : { ...dedupeInput, scope, fingerprint: fingerprint({ input }) },
    },
    scope,
    request,
    envelope,
  };
};
