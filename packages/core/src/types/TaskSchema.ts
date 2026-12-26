import type { JsonInput } from "src/types/JsonInput";
import type { SchemaValue } from "src/types/SchemaValue";
import type { StandardSchema } from "src/types/StandardSchema";

export type TaskSchema = StandardSchema<JsonInput | undefined, SchemaValue>;
