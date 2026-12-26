import type { SubmitRequest } from "src/types/SubmitRequest";

/**
 * A deterministic protocol fixture for adapter authors.
 *
 * @example
 * ```ts
 * const request = createSubmission("one");
 * ```
 */
export const createSubmission = (
  id: string,
  overrides: Partial<SubmitRequest> = {},
): SubmitRequest => ({
  job: { id },
  task: { id: "work", version: 1 },
  submission: { scope: "work", request: { id }, fingerprint: "envelope" },
  input: { kind: "json", value: { page: 1 } },
  policy: {
    retry: {
      maxRetries: 0,
      backoff: { initial: 1000, max: 60_000, jitter: "none" },
    },
    constraints: { network: null },
    timeout: null,
    priority: 0,
  },
  owner: null,
  effect: { key: id },
  timing: { at: 1000, delay: 0, notBefore: null, expires: null },
  dedupe: null,
  ...overrides,
});
