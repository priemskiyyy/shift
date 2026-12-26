import type {
  DiagnosticEvent,
  JobPage,
  JobView,
  Observed,
  StorageStatus,
} from "@priemskiyyy/shift";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, createMockQueue } from "@priemskiyyy/shift/mock";
import { expectTypeOf } from "vitest";

import type { ShiftProviderProps } from "src/context/ShiftProvider";
import type { createShift } from "src/hooks/shift.fixture";
import type { RegisteredShift } from "src/types/Register";
import { useJob } from "src/hooks/useJob";
import { useJobs } from "src/hooks/useJobs";
import { useObservable } from "src/hooks/useObservable";
import { useShift } from "src/hooks/useShift";
import { useShiftStatus } from "src/hooks/useShiftStatus";

const other = new Shift({
  namespace: "other",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: { drafts: task({ run: () => {} }) },
});

// The binding's tests register their Shift, so every export is typed by it.
expectTypeOf<RegisteredShift>().toEqualTypeOf<
  ReturnType<typeof createShift>["jobs"]
>();

// @ts-expect-error The provider refuses a Shift other than the registered one.
export const unregistered: ShiftProviderProps["shift"] = other;

type Registry =
  ReturnType<typeof createShift>["jobs"] extends Shift<infer TRegistry>
    ? TRegistry
    : never;

export const useTypeContracts = (id: string) => {
  const jobs = useShift();

  // Every hook keeps the definition of the handle it is given.
  expectTypeOf(useJob(jobs.task("work").job(id))).toEqualTypeOf<Observed<
    JobView<Registry["work"]>
  > | null>();
  expectTypeOf(useJob(jobs.job(id))).toEqualTypeOf<Observed<
    JobView<Registry[keyof Registry]>
  > | null>();
  expectTypeOf(useJobs(jobs.task("work").query())).toEqualTypeOf<Observed<
    JobPage<Registry["work"]>
  > | null>();
  expectTypeOf(useJobs(jobs.query())).toEqualTypeOf<Observed<
    JobPage<Registry[keyof Registry]>
  > | null>();
  expectTypeOf(useShiftStatus()).toEqualTypeOf<StorageStatus>();
  expectTypeOf(useObservable(jobs.status)).toEqualTypeOf<StorageStatus>();
  expectTypeOf(useObservable(jobs.diagnostics)).toEqualTypeOf<
    DiagnosticEvent[]
  >();

  // @ts-expect-error Only the registered Shift's tasks exist.
  jobs.task("drafts");
};
