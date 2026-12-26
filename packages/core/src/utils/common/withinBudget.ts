import type { ShiftRuntime } from "src/types/ShiftRuntime";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Races an operation against a time budget and an abort signal, and rejects
 * with `TIMEOUT` or `INTERRUPTED` when one wins.
 *
 * @example
 * ```ts
 * const value = await withinBudget(runtime, load(), 1000, signal);
 * ```
 */
export const withinBudget = <TValue>(
  runtime: ShiftRuntime,
  operation: Promise<TValue>,
  milliseconds: number,
  signal?: AbortSignal,
): Promise<TValue> =>
  new Promise((resolve, reject) => {
    let settled = false;
    let timer: { cancel: () => void } | null = null;

    const cleanup = () => {
      timer?.cancel();
      signal?.removeEventListener("abort", handleAbort);
    };

    const fail = (error: ShiftError) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      reject(error);
    };

    const handleAbort = () =>
      fail(
        new ShiftError({
          code: "INTERRUPTED",
          message: "The execution opportunity ended.",
        }),
      );

    operation.then(
      (value) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        resolve(value);
      },
      (error: Error) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        reject(error);
      },
    );

    signal?.addEventListener("abort", handleAbort);
    timer = runtime.setTimer(
      () =>
        fail(
          new ShiftError({
            code: "TIMEOUT",
            message: "The operation exceeded its soft budget.",
          }),
        ),
      Math.max(0, milliseconds),
    );

    if (signal?.aborted) {
      handleAbort();
    }
  });
