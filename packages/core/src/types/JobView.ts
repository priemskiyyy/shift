import type { JobState } from "src/types/JobState";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { StoredJob } from "src/types/StoredJob";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { TaskOwner } from "src/types/TaskOwner";

type JobIdentity = Pick<
  StoredJob,
  "id" | "task" | "revision" | "timestamps" | "counts" | "effect" | "progress"
> & { owner: TaskOwner | null };

type Lifecycle =
  | Exclude<StoredJob["lifecycle"], { state: "succeeded" | "running" }>
  | Omit<Extract<StoredJob["lifecycle"], { state: "running" }>, "lease">;

// A view without its payload still reports how the job ended, so a pruned failure keeps its error.
// One member per state keeps the union filterable by `state`, as `wait()` needs.
type DetachedState = Exclude<JobState, "failed" | "quarantined">;

type Detached =
  | { [TState in DetachedState]: { state: TState } }[DetachedState]
  | Extract<StoredJob["lifecycle"], { state: "failed" | "quarantined" }>;

/**
 * `output` is typed for a succeeded job and `null` once its payload was pruned
 * or is incompatible; other states carry none.
 *
 * @example
 * ```ts
 * if (job.state === "succeeded" && job.output !== null) {
 *   consume(job.output);
 * }
 * ```
 */
export type JobView<TDefinition extends TaskDefinition = TaskDefinition> =
  JobIdentity &
    (
      | ({
          payload: "pruned";
          input: null;
          checkpoint: null;
          output: null;
        } & Detached)
      | ({
          payload: "incompatible";
          reason: "task-unavailable" | "version" | "schema";
          input: null;
          checkpoint: null;
          output: null;
        } & Detached)
      | ({
          payload: "available";
          input: SchemaOutput<TDefinition["schemas"]["input"]>;
          checkpoint:
            SchemaOutput<TDefinition["schemas"]["checkpoint"]> | undefined;
        } & (
          | {
              state: "succeeded";
              output: SchemaOutput<TDefinition["schemas"]["output"]>;
            }
          | Lifecycle
        ))
    );

/**
 * The views `wait()` can resolve with: a job that ended, was quarantined, or
 * whose payload is incompatible with the running code.
 *
 * @example
 * ```ts
 * const settled: SettledJobView = result.value;
 * ```
 */
export type SettledJobView<
  TDefinition extends TaskDefinition = TaskDefinition,
> = Extract<
  JobView<TDefinition>,
  | { state: "succeeded" | "failed" | "cancelled" | "expired" | "quarantined" }
  | { payload: "incompatible" }
>;
