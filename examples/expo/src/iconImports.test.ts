import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const BARREL_IMPORT = /^import \{[^}]*\} from "phosphor-react-native";/m;

const barrelImports = readdirSync(import.meta.dirname, {
  recursive: true,
  withFileTypes: true,
}).flatMap((entry) => {
  if (!entry.isFile() || !entry.name.endsWith(".tsx")) {
    return [];
  }

  const source = readFileSync(join(entry.parentPath, entry.name), "utf8");

  if (!BARREL_IMPORT.test(source)) {
    return [];
  }

  return [entry.name];
});

// The package barrel makes Metro bundle every icon, three times the size of the rest of the app.
test("icons are imported one by one, never from the package barrel", () => {
  expect(barrelImports).toEqual([]);
});
