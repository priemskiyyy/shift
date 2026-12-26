import type { StoredNamespace } from "src/types/StoredNamespace";

/**
 * What the core asks an adapter to open: a namespace and the configuration it
 * should hold.
 */
export type QueueOpenRequest = {
  namespace: string;
  configuration: StoredNamespace["configuration"];
};
