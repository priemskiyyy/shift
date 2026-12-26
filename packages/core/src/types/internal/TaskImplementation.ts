import type { PreparedTask } from "src/types/internal/PreparedTask";
import type { JobPolicy } from "src/types/JobPolicy";
import type { Migration } from "src/types/Migration";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { SchemaValue } from "src/types/SchemaValue";

export type TaskImplementation = {
  identity: { version: number };
  migrations: Record<number, Migration>;
  policy: JobPolicy;
  validateInput: (input: RawEnvelope) => Promise<void>;
  validateCheckpoint: (checkpoint: RawEnvelope) => Promise<void>;
  prepareExecution: (
    input: RawEnvelope,
    checkpoint: RawEnvelope,
  ) => Promise<PreparedTask>;
  hydrate: (
    input: RawEnvelope,
    checkpoint: RawEnvelope,
    output: RawEnvelope | null,
  ) => Promise<{
    input: SchemaValue;
    checkpoint: SchemaValue;
    output: SchemaValue;
  }>;
};
