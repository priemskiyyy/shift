import type { Duration } from "src/types/Duration";
import type { JobPolicy } from "src/types/JobPolicy";
import type { RetryPolicy } from "src/types/RetryPolicy";
import {
  DEFAULT_RETRY_INITIAL,
  DEFAULT_RETRY_LIMIT,
} from "src/utils/constants/defaults";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { toTimerMilliseconds } from "src/utils/internal/options/toTimerMilliseconds";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { policySchema } from "src/utils/internal/schema/policySchema";

type GetTaskPolicyOptions = {
  retry: RetryPolicy | undefined;
  network: "online" | "unmetered" | undefined;
  timeout: Duration | undefined;
};

export const getTaskPolicy = (options: GetTaskPolicyOptions): JobPolicy => {
  const { retry, network, timeout } = options;

  const policy: JobPolicy = {
    retry: {
      maxRetries: retry?.maxRetries ?? 0,
      backoff: {
        initial:
          retry?.backoff === undefined
            ? DEFAULT_RETRY_INITIAL
            : toMilliseconds(retry.backoff.initial, "retry.backoff.initial"),
        max:
          retry?.backoff === undefined
            ? DEFAULT_RETRY_LIMIT
            : toMilliseconds(retry.backoff.max, "retry.backoff.max"),
        jitter: retry?.backoff?.jitter ?? "full",
      },
    },
    constraints: { network: network ?? null },
    timeout:
      timeout === undefined
        ? null
        : toTimerMilliseconds(timeout, "The task timeout"),
    priority: 0,
  };

  parseOption(policySchema, policy, {
    code: "INVALID_CONFIGURATION",
    message: "The task policy is not valid.",
  });

  return policy;
};
