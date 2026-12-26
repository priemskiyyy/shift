import type { TaskSchema } from "src/types/TaskSchema";

export type SchemaInput<TSchema> = TSchema extends TaskSchema
  ? NonNullable<TSchema["~standard"]["types"]>["input"]
  : undefined;
