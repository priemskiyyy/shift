import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

// Expo names the iOS target and its Swift module after the app. A module named like a
// system module, such as Apple's own `Dispatch`, fails to compile with a circular dependency.
const SYSTEM_MODULES = [
  "Dispatch",
  "Foundation",
  "UIKit",
  "SwiftUI",
  "Swift",
  "Combine",
  "CoreData",
  "Darwin",
  "ObjectiveC",
  "XCTest",
];

test("the app name does not become a Swift module that shadows a system module", () => {
  const config: { expo: { name: string } } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, "../app.json"), "utf8"),
  );

  const moduleName = config.expo.name.replace(/[^A-Za-z0-9]/g, "");

  expect(moduleName).not.toBe("");
  expect(SYSTEM_MODULES).not.toContain(moduleName);
  expect(moduleName).toMatch(/^[A-Za-z]/);
});
