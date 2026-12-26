import type { PropsWithChildren } from "react";
import { ValueStore } from "@priemskiyyy/shift/adapter";
import { accepted } from "@priemskiyyy/shift/mock";
import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import type { RegisteredShift } from "src/types/Register";
import { ShiftProvider } from "src/context/ShiftProvider";
import { createShift } from "src/hooks/shift.fixture";
import { useJob } from "src/hooks/useJob";
import { useJobs } from "src/hooks/useJobs";
import { useObservable } from "src/hooks/useObservable";
import { useShift } from "src/hooks/useShift";
import { useShiftStatus } from "src/hooks/useShiftStatus";

afterEach(cleanup);

const withShift =
  (shift: RegisteredShift) =>
  ({ children }: PropsWithChildren) => (
    <StrictMode>
      <ShiftProvider shift={shift}>{children}</ShiftProvider>
    </StrictMode>
  );

test("job and query hooks hydrate without starting work", async () => {
  const { jobs, runtime, calls } = createShift();
  const job = accepted(await jobs.task("work").enqueue());
  const query = jobs.query({ limit: 10 });

  const hook = renderHook(() => ({ job: useJob(job), page: useJobs(query) }), {
    wrapper: withShift(jobs),
  });

  await act(() => runtime.flush());
  expect(hook.result.current.job).toMatchObject({
    status: "ready",
    value: { state: "queued" },
  });
  expect(hook.result.current.page).toMatchObject({
    status: "ready",
    value: { items: [{ id: job.id }] },
  });
  expect(calls()).toBe(0);
  hook.unmount();
  expect(runtime.pendingTimers()).toBe(0);
  await jobs.dispose();
});

test("a missing job or query answers null and subscribes to nothing", () => {
  const { jobs } = createShift();

  const hook = renderHook(() => ({ job: useJob(null), page: useJobs(null) }), {
    wrapper: withShift(jobs),
  });

  expect(hook.result.current).toEqual({ job: null, page: null });
});

test("the provider publishes one Shift and a hook outside it reports misconfiguration", () => {
  const { jobs } = createShift();

  expect(
    renderHook(() => useShift(), { wrapper: withShift(jobs) }).result.current,
  ).toBe(jobs);
  expect(() => renderHook(() => useShift())).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("the status hook follows storage opening without opening it", async () => {
  const { jobs, runtime } = createShift();

  const hook = renderHook(() => useShiftStatus(), {
    wrapper: withShift(jobs),
  });

  expect(hook.result.current).toEqual({ status: "uninitialized" });
  await act(async () => {
    await jobs.ready();
    await runtime.flush();
  });
  expect(hook.result.current).toEqual({ status: "ready" });
  await jobs.dispose();
});

test("Strict Mode subscriptions clean up and follow handle replacement", () => {
  const first = new ValueStore({ count: 1 });
  const second = new ValueStore({ count: 2 });
  let active = 0;

  const makeHandle = (source: ValueStore<{ count: number }>) => ({
    get: source.get,
    subscribe: (listener: () => void) => {
      active += 1;

      const unsubscribe = source.subscribe(listener);

      return () => {
        active -= 1;
        unsubscribe();
      };
    },
  });

  const one = makeHandle(first);
  const two = makeHandle(second);

  const hook = renderHook(({ handle }) => useObservable(handle), {
    initialProps: { handle: one },
    wrapper: StrictMode,
  });

  expect(active).toBe(1);
  expect(hook.result.current.count).toBe(1);
  hook.rerender({ handle: two });
  expect(active).toBe(1);
  expect(hook.result.current.count).toBe(2);
  act(() => first.set({ count: 9 }));
  expect(hook.result.current.count).toBe(2);
  act(() => second.set({ count: 3 }));
  expect(hook.result.current.count).toBe(3);
  hook.unmount();
  expect(active).toBe(0);
});

test("hydration matches server markup even when the handle has loaded since", async () => {
  const { jobs, runtime } = createShift();
  const job = accepted(await jobs.task("work").enqueue());

  await job.read();
  expect(job.get().status).toBe("ready");

  const Probe = () => <span>{useJob(job)?.status}</span>;
  const container = document.createElement("div");
  let mismatches = 0;

  // The markup a server render of `Probe` produced before anything was loaded.
  container.innerHTML = "<span>uninitialized</span>";

  await act(async () => {
    hydrateRoot(
      container,
      <ShiftProvider shift={jobs}>
        <Probe />
      </ShiftProvider>,
      {
        onRecoverableError: () => {
          mismatches += 1;
        },
      },
    );
    await runtime.flush();
  });

  expect(mismatches).toBe(0);
  expect(container.textContent).toBe("ready");
  await jobs.dispose();
});
