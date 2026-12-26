import type { RetryPolicy } from "@priemskiyyy/shift";

/** How both tasks retry a failed request: the first attempt, then up to four more, waiting 2, 4, 8 and 16 s. */
export const RETRY: RetryPolicy = {
  maxRetries: 4,
  backoff: {
    initial: { seconds: 2 },
    max: { seconds: 20 },
    jitter: "none",
  },
};
