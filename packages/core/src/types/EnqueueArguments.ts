import type { EnqueueOptions } from "src/types/EnqueueOptions";
import type { SchemaInput } from "src/types/SchemaInput";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { TaskSchema } from "src/types/TaskSchema";

export type EnqueueArguments<TDefinition extends TaskDefinition> =
  TDefinition["schemas"]["input"] extends TaskSchema
    ? TDefinition["owned"] extends true
      ? [
          input: SchemaInput<TDefinition["schemas"]["input"]>,
          options: EnqueueOptions<TDefinition>,
        ]
      : [
          input: SchemaInput<TDefinition["schemas"]["input"]>,
          options?: EnqueueOptions<TDefinition>,
        ]
    : TDefinition["owned"] extends true
      ? [options: EnqueueOptions<TDefinition>]
      : [options?: EnqueueOptions<TDefinition>];
