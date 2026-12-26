import { expect, test } from "vitest";

import { ValueStore } from "src/utils/common/ValueStore";
import { ObservedRecord } from "src/utils/internal/handles/ObservedRecord";

test("stale hydration cannot overwrite a newer snapshot and identical revisions keep reference identity", async () => {
  let finish = (value: { value: number; revision: string }) => {
    Promise.resolve(value).catch(() => {});
  };

  let first = true;

  const record = new ObservedRecord<number>(
    async () => {
      if (first) {
        first = false;

        return new Promise((resolve) => {
          finish = resolve;
        });
      }

      return { value: 2, revision: "2" };
    },
    () => () => {},
    false,
  );

  const older = record.refresh();

  await record.refresh();

  const current = record.get();

  finish({ value: 1, revision: "1" });
  await older;
  expect(record.get()).toBe(current);
  await record.refresh();
  expect(record.get()).toBe(current);
  record.close();
  expect(record.get()).toEqual({ status: "disposed", previous: 2 });
});

test("publication isolates throwing listeners and duplicate subscriptions remain independent", () => {
  const state = new ValueStore(0);
  const values: number[] = [];

  const listener = () => {
    values.push(state.get());
  };

  const first = state.subscribe(listener);
  const second = state.subscribe(listener);

  state.subscribe(() => {
    throw new Error("UI failure");
  });
  state.subscribe(() => {
    if (state.get() === 1) {
      state.set(2);
    }
  });
  state.set(1);
  expect(values).toEqual([1, 1, 2, 2]);
  first();
  state.set(3);
  expect(values.at(-1)).toBe(3);
  expect(values).toHaveLength(5);
  second();
  state.clear();
});

test("a record created after disposal starts out disposed and never loads", async () => {
  let loads = 0;

  const record = new ObservedRecord<number>(
    async () => {
      loads += 1;

      return { value: 1, revision: "1" };
    },
    () => () => {},
    true,
  );

  expect(record.get()).toEqual({ status: "disposed", previous: null });
  expect(await record.refresh()).toEqual({
    status: "disposed",
    previous: null,
  });
  expect(loads).toBe(0);
});

test("a failed read keeps the original error as the cause of its error snapshot", async () => {
  const failure = new SyntaxError("Unexpected end of JSON input");

  const record = new ObservedRecord<number>(
    async () => {
      throw failure;
    },
    () => () => {},
    false,
  );

  expect(await record.refresh()).toMatchObject({
    status: "error",
    error: { code: "QUEUE_IO", cause: failure },
  });
});

test("a read that failed while a later one is on its way tells only its caller", async () => {
  let isBroken = true;

  let release = () => {};

  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  const record = new ObservedRecord<number>(
    async () => {
      if (isBroken) {
        isBroken = false;

        throw new Error("busy");
      }

      await held;

      return { value: 2, revision: "2" };
    },
    () => () => {},
    false,
  );

  const seen: string[] = [];

  record.subscribe(() => seen.push(record.get().status));

  const second = record.refresh();

  await Promise.resolve();
  await Promise.resolve();
  release();
  expect(await second).toMatchObject({ status: "ready", value: 2 });
  expect(seen).toEqual(["loading", "ready"]);

  isBroken = true;

  const [failed, fresh] = await Promise.all([
    record.refresh(),
    record.refresh(),
  ]);

  expect(failed).toMatchObject({ status: "error", previous: 2 });
  expect(fresh).toMatchObject({ status: "ready", value: 2 });
  expect(seen).toEqual(["loading", "ready"]);
});
