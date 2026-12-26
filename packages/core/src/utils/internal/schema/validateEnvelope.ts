import type { RawEnvelope } from "src/types/RawEnvelope";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { SchemaValue } from "src/types/SchemaValue";
import type { StandardIssue } from "src/types/StandardIssue";
import type { TaskSchema } from "src/types/TaskSchema";
import { REPORTED_PATHS } from "src/utils/constants/limits";
import { limitText } from "src/utils/internal/schema/limitText";
import { ShiftError } from "src/utils/ShiftError";

// Only where the value failed is reported: a message could quote private data.
const describeStandardIssues = (issues: Iterable<StandardIssue>) => {
  const paths: string[] = [];

  for (const issue of issues) {
    const segments = [...(issue.path ?? [])].map((segment) =>
      (typeof segment === "object" ? segment.key : segment).toString(),
    );

    paths.push(
      segments.length === 0 ? "the root" : limitText(segments.join(".")),
    );

    if (paths.length === REPORTED_PATHS) {
      break;
    }
  }

  if (paths.length === 0) {
    return "the root";
  }

  return paths.join(", ");
};

// The schema is the runtime witness for this input/output relationship.
export function validateEnvelope<TSchema extends TaskSchema | undefined>(
  schema: TSchema | undefined,
  envelope: RawEnvelope,
): Promise<SchemaOutput<TSchema>>;

export async function validateEnvelope(
  schema: TaskSchema | undefined,
  envelope: RawEnvelope,
): Promise<SchemaValue> {
  if (schema === undefined) {
    if (envelope.kind !== "absent") {
      throw new ShiftError({
        code: "VALIDATION",
        message: "This task did not declare a schema for that value.",
      });
    }

    return undefined;
  }

  // An envelope was captured when it was built or stored, so the schema sees it as it is.
  const result = await schema["~standard"].validate(
    envelope.kind === "absent" ? undefined : envelope.value,
  );

  if (result.issues !== undefined) {
    throw new ShiftError({
      code: "VALIDATION",
      message: `The task schema rejected the value at ${describeStandardIssues(result.issues)}.`,
    });
  }

  return result.value;
}
