import type { StoredNamespace } from "src/types/StoredNamespace";

type Configuration = StoredNamespace["configuration"];

/**
 * Compares the configuration a namespace was created with and the one an app
 * requests when it reopens. Limits are tuning, so an app update may change
 * them; only the installation binding requirement is part of the namespace's
 * durable identity.
 *
 * @example
 * ```ts
 * const outcome = reconcileConfiguration(
 *   stored.configuration,
 *   request.configuration,
 * );
 * ```
 */
export const reconcileConfiguration = (
  stored: Configuration,
  requested: Configuration,
): "same" | "update" | "conflict" => {
  if (stored.requireBinding !== requested.requireBinding) {
    return "conflict";
  }

  if (
    stored.concurrency === requested.concurrency &&
    stored.capacity === requested.capacity
  ) {
    return "same";
  }

  return "update";
};
