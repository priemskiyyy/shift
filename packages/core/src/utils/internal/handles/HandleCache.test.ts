import { expect, test } from "vitest";

import { HandleCache } from "src/utils/internal/handles/HandleCache";

const createHandle = (name: string, idle = true) => ({
  name,
  idle: () => idle,
});

test("a full cache makes room by dropping the oldest idle handle", () => {
  const cache = new HandleCache<ReturnType<typeof createHandle>>(2);

  cache.set("a", createHandle("a"));
  cache.set("b", createHandle("b"));
  cache.set("c", createHandle("c"));
  expect(cache.get("a")).toBeUndefined();
  expect(cache.get("b")?.name).toBe("b");
  expect(cache.get("c")?.name).toBe("c");
});

test("a handle that is being watched is never evicted, even over the limit", () => {
  const cache = new HandleCache<ReturnType<typeof createHandle>>(1);
  const watched = createHandle("a", false);

  cache.set("a", watched);
  cache.set("b", createHandle("b"));
  cache.set("c", createHandle("c"));
  expect(cache.get("a")).toBe(watched);
  expect(cache.get("b")).toBeUndefined();
});

test("reading a handle makes it the most recently used", () => {
  const cache = new HandleCache<ReturnType<typeof createHandle>>(2);

  cache.set("a", createHandle("a"));
  cache.set("b", createHandle("b"));
  cache.get("a");
  cache.set("c", createHandle("c"));
  expect(cache.get("a")?.name).toBe("a");
  expect(cache.get("b")).toBeUndefined();
});

test("every cached handle can be listed and the cache can be cleared", () => {
  const cache = new HandleCache<ReturnType<typeof createHandle>>(5);

  cache.set("a", createHandle("a"));
  cache.set("b", createHandle("b"));
  expect([...cache.values()].map((handle) => handle.name)).toEqual(["a", "b"]);
  cache.clear();
  expect([...cache.values()]).toEqual([]);
});
