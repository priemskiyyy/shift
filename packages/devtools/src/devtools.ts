import type { JobPage, JobView, Observed } from "@priemskiyyy/shift";
import { ShiftError } from "@priemskiyyy/shift";
import { ValueStore } from "@priemskiyyy/shift/adapter";

import type { DevtoolsJob } from "src/types/DevtoolsJob";
import type { DevtoolsSnapshot } from "src/types/DevtoolsSnapshot";
import type { DevtoolsSource } from "src/types/DevtoolsSource";

const DEVTOOLS_LIMIT = 50;

const getErrorSummary = (job: JobView): DevtoolsJob["error"] => {
  if (!("error" in job)) {
    return null;
  }

  return Object.freeze({ code: job.error.code, category: job.error.category });
};

const toDevtoolsJob = (job: JobView): DevtoolsJob => {
  const { id, task, state, payload, counts, timestamps, effect } = job;

  return Object.freeze({
    id,
    task: Object.freeze({ ...task }),
    state,
    payload,
    counts: Object.freeze({ ...counts }),
    timestamps: Object.freeze({ ...timestamps }),
    effect: Object.freeze({ outcome: effect.outcome }),
    error: getErrorSummary(job),
  });
};

const toQueueSnapshot = (
  observed: Observed<JobPage>,
): DevtoolsSnapshot["queue"] => {
  if (observed.status === "error") {
    // A copy without the cause: a driver error can carry SQL text or file paths.
    return Object.freeze({
      status: "error",
      error: Object.freeze(
        new ShiftError({
          code: observed.error.code,
          message: observed.error.message,
        }),
      ),
      previous: null,
    });
  }

  if (observed.status === "disposed") {
    return Object.freeze({ status: "disposed", previous: null });
  }

  if (observed.status !== "ready") {
    return Object.freeze({ status: observed.status });
  }

  const items = observed.value.items.map(toDevtoolsJob);

  Object.freeze(items);

  const value = { items, next: observed.value.next };

  Object.freeze(value);

  return Object.freeze({ status: "ready", value });
};

const toSnapshot = (
  observed: Observed<JobPage>,
  background: DevtoolsSnapshot["background"],
  diagnostics: DevtoolsSnapshot["diagnostics"],
): DevtoolsSnapshot =>
  Object.freeze({
    queue: toQueueSnapshot(observed),
    background,
    diagnostics,
  });

/**
 * Passive, payload-free inspector model for a UI of your choice.
 *
 * @example
 * ```ts
 * const inspector = devtools(jobs);
 * inspector.subscribe(render);
 * ```
 */
export const devtools = (source: DevtoolsSource) => {
  const page = source.query({ limit: DEVTOOLS_LIMIT, order: "newest" });

  let seen = {
    observed: page.get(),
    background: source.background.status.get(),
    diagnostics: source.diagnostics.get(),
  };

  const state = new ValueStore(
    toSnapshot(seen.observed, seen.background, seen.diagnostics),
  );

  let subscribers = 0;
  let closed = false;
  let cleanup: Array<() => void> = [];

  const update = () => {
    if (closed) {
      return;
    }

    const next = {
      observed: page.get(),
      background: source.background.status.get(),
      diagnostics: source.diagnostics.get(),
    };

    // Every input is an immutable snapshot, so an unchanged one needs no new model.
    if (
      next.observed === seen.observed &&
      next.background === seen.background &&
      next.diagnostics === seen.diagnostics
    ) {
      return;
    }

    seen = next;
    state.set(toSnapshot(next.observed, next.background, next.diagnostics));
  };

  return {
    get: state.get,
    subscribe: (listener: () => void) => {
      if (closed) {
        return () => {};
      }

      const unsubscribe = state.subscribe(listener);

      subscribers += 1;

      if (subscribers === 1) {
        cleanup = [
          page.subscribe(update),
          source.background.status.subscribe(update),
          source.diagnostics.subscribe(update),
        ];
        update();
      }

      let subscribed = true;

      return () => {
        if (!subscribed) {
          return;
        }

        subscribed = false;
        unsubscribe();
        subscribers -= 1;

        if (subscribers === 0) {
          cleanup.forEach((dispose) => dispose());
          cleanup = [];
        }
      };
    },
    read: async () => {
      await page.read();
      update();

      return state.get();
    },
    dispose: () => {
      closed = true;
      cleanup.forEach((dispose) => dispose());
      cleanup = [];
      state.clear();
    },
  };
};
