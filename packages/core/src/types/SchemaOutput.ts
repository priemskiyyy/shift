import type { TaskSchema } from "src/types/TaskSchema";

export type SchemaOutput<TSchema> = TSchema extends TaskSchema
  ? NonNullable<TSchema["~standard"]["types"]>["output"]
  : undefined;
