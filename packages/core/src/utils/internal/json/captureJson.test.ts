import { expect, test } from "vitest";

import { canonicalJson } from "src/utils/internal/json/canonicalJson";
import { captureJson } from "src/utils/internal/json/captureJson";
import { encodeKey } from "src/utils/internal/keys/encodeKey";

test("capture detaches caller data before asynchronous validation", () => {
  const input = { page: { number: 1 } };
  const captured = captureJson(input);

  input.page.number = 2;

  expect(captured).toEqual({ page: { number: 1 } });
  expect(Object.isFrozen(captured)).toBe(true);
});

test("accessors and toJSON never run while capturing input", () => {
  let called = false;

  const getter = {
    get secret() {
      called = true;

      return "secret";
    },
  };

  expect(() => captureJson(getter)).toThrow(
    expect.objectContaining({ code: "VALIDATION" }),
  );
  expect(() =>
    captureJson({
      toJSON: () => {
        called = true;

        return {};
      },
    }),
  ).toThrow();
  expect(called).toBe(false);
});

test("invalid JSON values, sparse arrays and cycles fail before acceptance", () => {
  const cyclic: { next?: object } = {};

  cyclic.next = cyclic;

  for (const value of [
    cyclic,
    new Date(),
    new Map(),
    new Set(),
    [undefined],
    new Array(2),
    NaN,
    Infinity,
    1n,
    Symbol("key"),
    () => {},
  ]) {
    expect(() => captureJson(value)).toThrow(
      expect.objectContaining({ code: "VALIDATION" }),
    );
  }

  expect(() => captureJson({ items: [1, () => {}] })).toThrow(
    "the value.items[1] is a function, which JSON cannot hold",
  );
  expect(() => captureJson({ at: new Date() })).toThrow("the value.at");

  const shared = { value: "same" };

  expect(captureJson({ first: shared, second: shared })).toEqual({
    first: shared,
    second: shared,
  });
});

test("a property set to undefined is absent, as in JSON, and an undefined array item is still refused", () => {
  expect(captureJson({ kept: 1, dropped: undefined })).toEqual({ kept: 1 });
  expect(captureJson({ nested: { dropped: undefined } })).toEqual({
    nested: {},
  });
  expect(() => captureJson({ list: [undefined] })).toThrow("the value.list[0]");
});

test("canonical keys preserve scalar types, Unicode and boundaries", () => {
  expect(encodeKey(["a:b", "c"])).not.toBe(encodeKey(["a", "b:c"]));
  expect(encodeKey([1])).not.toBe(encodeKey(["1"]));
  expect(encodeKey(["é", null, true])).toBe(
    "v1:%5B%22%C3%A9%22%2Cnull%2Ctrue%5D",
  );
  expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
});

test("the size limit counts UTF-8 bytes, not characters", () => {
  expect(() => captureJson("éé", 4)).toThrow(
    expect.objectContaining({ code: "VALIDATION" }),
  );
});
