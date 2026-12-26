import type { SchemaValue } from "src/types/SchemaValue";
import type { TaskContextBase } from "src/types/TaskContextBase";
import type { TaskOwner } from "src/types/TaskOwner";

export type ExecutionContext = TaskContextBase & {
  saveCheckpoint: (value: SchemaValue) => Promise<void>;
  owner: TaskOwner | null;
};
