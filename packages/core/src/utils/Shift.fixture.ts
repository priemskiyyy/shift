import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import type { ShiftOptions } from "src/types/ShiftOptions";
import type { TaskDefinition } from "src/types/TaskDefinition";
import { Shift } from "src/utils/Shift";

type CreateShiftOptions<TRegistry extends Record<string, TaskDefinition>> =
  Pick<ShiftOptions<TRegistry>, "tasks"> & Partial<ShiftOptions<TRegistry>>;

/** A Shift over a fresh mock queue and mock runtime, unless the test passes its own. */
export const createShift = <TRegistry extends Record<string, TaskDefinition>>(
  options: CreateShiftOptions<TRegistry>,
) =>
  new Shift({
    namespace: "test",
    runtime: createMockRuntime(),
    queue: createMockQueue(),
    ...options,
  });
