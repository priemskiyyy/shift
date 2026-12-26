/**
 * What one commit wrote, so an observer can skip a commit that cannot affect
 * it. `unknown` means the writes are not known, such as another process's
 * commit or a lost acknowledgement, and everything must be read again.
 *
 * @example
 * ```ts
 * session.observe((change) => {
 *   if (change.kind === "unknown" || change.jobs.includes(jobId)) {
 *     reload();
 *   }
 * });
 * ```
 */
export type QueueChange =
  { kind: "unknown" } | { kind: "records"; jobs: string[]; owners: string[] };
