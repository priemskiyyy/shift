import type { RawEnvelope } from "src/types/RawEnvelope";
import type { TaskContinuation } from "src/utils/internal/tasks/TaskContinuation";

export type InvocationResult =
  | { status: "returned"; output: RawEnvelope }
  | { status: "continued"; continuation: TaskContinuation }
  | { status: "failed"; error: Error }
  | { status: "invalid-output" };
