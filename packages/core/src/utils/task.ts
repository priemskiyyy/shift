import type { PreparedTask } from "src/types/internal/PreparedTask";
import type { TaskImplementation } from "src/types/internal/TaskImplementation";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { SchemaValue } from "src/types/SchemaValue";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { TaskOptions } from "src/types/TaskOptions";
import type { TaskResult } from "src/types/TaskResult";
import type { TaskSchema } from "src/types/TaskSchema";
import { captureEnvelope } from "src/utils/internal/json/captureEnvelope";
import { validateEnvelope } from "src/utils/internal/schema/validateEnvelope";
import { assertMigrations } from "src/utils/internal/tasks/assertMigrations";
import { createTaskContext } from "src/utils/internal/tasks/createTaskContext";
import { getTaskPolicy } from "src/utils/internal/tasks/getTaskPolicy";
import { TaskContinuation } from "src/utils/internal/tasks/TaskContinuation";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Declares a task with schema-derived input, output, checkpoint and ownership.
 *
 * @example
 * ```ts
 * const send = task({
 *   input: z.object({ to: z.string() }),
 *   retry: { maxRetries: 3 },
 *   run: async ({ to }, context) => {
 *     await mailer.send(to, { idempotencyKey: context.effect.key });
 *   },
 * });
 * ```
 */
export function task<
  TInput extends TaskSchema | undefined = undefined,
  TOutput extends TaskSchema | undefined = undefined,
  TCheckpoint extends TaskSchema | undefined = undefined,
  const TOwned extends boolean = false,
  const TResult extends TaskResult<TOutput> = TaskResult<TOutput>,
>(
  options: TaskOptions<TInput, TOutput, TCheckpoint, TOwned, TResult>,
): NoInfer<TaskDefinition<TInput, TOutput, TCheckpoint, TOwned>>;

export function task<
  TInput extends TaskSchema | undefined,
  TOutput extends TaskSchema | undefined,
  TCheckpoint extends TaskSchema | undefined,
  TOwned extends boolean,
>(
  options: TaskOptions<TInput, TOutput, TCheckpoint, TOwned>,
): TaskDefinition<
  TInput | undefined,
  TOutput | undefined,
  TCheckpoint | undefined
> {
  const version = options.version ?? 1;

  if (!Number.isSafeInteger(version) || version < 1) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: "task({ version }) must be a positive safe integer.",
    });
  }

  assertMigrations(options.migrations, version);

  const policy = getTaskPolicy({
    retry: options.retry,
    network: options.constraints?.network,
    timeout: options.timeout,
  });

  // Conditional schema types stay correlated here after the raw-data validator has succeeded.
  const parseInput = async (input: RawEnvelope) =>
    await validateEnvelope<TInput>(options.input, input);

  const parseCheckpoint = async (checkpoint: RawEnvelope) => {
    if (checkpoint.kind === "absent") {
      return undefined;
    }

    return validateEnvelope(options.checkpoint, checkpoint);
  };

  const validateInput: TaskImplementation["validateInput"] = async (raw) => {
    await parseInput(raw);
  };

  const prepareExecution: TaskImplementation["prepareExecution"] = async (
    input,
    checkpoint,
  ) => {
    const parsed = await parseInput(input);

    const state = await parseCheckpoint(checkpoint);

    const invoke: PreparedTask = async (context) => {
      const taskContext = createTaskContext(
        context,
        options.checkpoint,
        state,
        options.owned === true,
      );

      let output: SchemaValue | void;

      try {
        output = await options.run(parsed, taskContext);
      } catch (error) {
        return {
          status: "failed",
          error:
            error instanceof Error
              ? error
              : new Error("The task threw a non-Error value."),
        };
      }

      if (output instanceof TaskContinuation) {
        return { status: "continued", continuation: output };
      }

      try {
        const rawOutput = captureEnvelope(output);

        await validateEnvelope(options.output, rawOutput);

        return { status: "returned", output: rawOutput };
      } catch {
        return { status: "invalid-output" };
      }
    };

    return invoke;
  };

  const implementation: TaskImplementation = {
    identity: Object.freeze({ version }),
    migrations: Object.freeze({ ...options.migrations }),
    policy: Object.freeze(policy),
    validateInput,
    prepareExecution,
    validateCheckpoint: async (checkpoint) => {
      await validateEnvelope(options.checkpoint, checkpoint);
    },
    hydrate: async (input, checkpoint, output) => ({
      input: await parseInput(input),
      checkpoint: await parseCheckpoint(checkpoint),
      output:
        output === null
          ? undefined
          : await validateEnvelope(options.output, output),
    }),
  };

  return Object.freeze({
    schemas: Object.freeze({
      input: options.input,
      output: options.output,
      checkpoint: options.checkpoint,
    }),
    owned: options.owned === true,
    implementation: Object.freeze(implementation),
  });
}
