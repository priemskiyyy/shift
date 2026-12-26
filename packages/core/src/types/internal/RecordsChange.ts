import type { QueueChange } from "src/types/QueueChange";

/** A commit whose writes are known: the jobs and owner generations it touched. */
export type RecordsChange = Extract<QueueChange, { kind: "records" }>;
