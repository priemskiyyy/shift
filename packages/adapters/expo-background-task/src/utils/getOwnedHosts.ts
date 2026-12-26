import type { ExpoTaskManagerLike } from "src/types/ExpoTaskManagerLike";
import type { OwnedHost } from "src/types/internal/OwnedHost";

const HOSTS = new WeakMap<ExpoTaskManagerLike, Map<string, OwnedHost>>();

/** The hosts that own native tasks on one task manager. A task name can be defined once per runtime, so they outlive every adapter. */
export const getOwnedHosts = (taskManager: ExpoTaskManagerLike) => {
  const existing = HOSTS.get(taskManager);

  if (existing !== undefined) {
    return existing;
  }

  const created = new Map<string, OwnedHost>();

  HOSTS.set(taskManager, created);

  return created;
};
