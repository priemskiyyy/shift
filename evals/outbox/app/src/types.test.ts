import { expect, test } from "vitest";
import type { Storage } from "src/types";

test("a storage gives back what it was given", () => {
  const kept = new Map<string, string>();

  const storage: Storage = {
    get: (name) => kept.get(name) ?? null,
    set: (name, value) => {
      if (value === null) {
        kept.delete(name);

        return;
      }

      kept.set(name, value);
    },
  };

  storage.set("a", "1");
  expect(storage.get("a")).toBe("1");
  storage.set("a", null);
  expect(storage.get("a")).toBeNull();
});
