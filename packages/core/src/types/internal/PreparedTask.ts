import type { ExecutionContext } from "src/types/internal/ExecutionContext";
import type { InvocationResult } from "src/types/internal/InvocationResult";

export type PreparedTask = (
  context: ExecutionContext,
) => Promise<InvocationResult>;
