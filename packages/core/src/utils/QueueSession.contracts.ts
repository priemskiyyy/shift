import { expectTypeOf } from "vitest";

import type { ClaimRequest } from "src/types/ClaimRequest";
import type { ControlLease } from "src/types/ControlLease";
import type { ExecutionCommand } from "src/types/ExecutionCommand";
import type { MutationResult } from "src/types/MutationResult";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { QueueSession } from "src/utils/QueueSession";

type Refusal = Exclude<MutationResult, { status: "applied" }>;

// The control record is always a lease; "no lease" is the absence of a row.
expectTypeOf<
  Parameters<QueueTransaction["control"]["write"]>[0]
>().toEqualTypeOf<ControlLease>();

const refuse = (refusal: Refusal) => refusal;

// A refusal names its reason from a closed list per status, so a misspelling fails to compile instead of never matching.
// @ts-expect-error a misspelled reason is not a reason.
refuse({ status: "blocked", reason: "namespace-concurency" });
// @ts-expect-error a stale refusal cannot carry a blocked reason.
refuse({ status: "stale", reason: "fairness-refresh" });
refuse({ status: "blocked", reason: "namespace-concurrency" });

export const checkClaim = async (
  session: QueueSession,
  request: ClaimRequest,
) => {
  const result = await session.claim(request);

  if (result.status !== "applied") {
    return;
  }

  const phase: "preparing" = result.job.lifecycle.phase;

  // @ts-expect-error a successful claim cannot have a pruned payload.
  result.job.payload.at.toFixed();

  return {
    phase,
    input: result.job.payload.input,
    lease: result.job.lifecycle.lease,
  };
};

export const checkCurrent = async (
  session: QueueSession,
  command: ExecutionCommand,
) => {
  const result = await session.assertCurrent(command);

  if (result.status !== "applied") {
    return;
  }

  return {
    lease: result.job.lifecycle.lease,
    checkpoint: result.job.payload.checkpoint,
  };
};

export const checkInvocation = async (
  session: QueueSession,
  command: ExecutionCommand,
) => {
  const result = await session.authorizeInvocation(command);

  if (result.status !== "applied") {
    return;
  }

  const phase: "executing" = result.job.lifecycle.phase;

  return { phase, input: result.job.payload.input };
};
