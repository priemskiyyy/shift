import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const directories = [
  "core",
  "react",
  "devtools",
  ...readdirSync(new URL("./packages/adapters", import.meta.url)).map(
    (name) => `adapters/${name}`,
  ),
];

const root = fileURLToPath(new URL(".", import.meta.url));

const packagePaths = new Map(
  directories.map((directory) => [
    directory === "core"
      ? "@priemskiyyy/shift"
      : `@priemskiyyy/shift-${directory.replace("adapters/", "")}`,
    resolve(root, "packages", directory, "src"),
  ]),
);

const exampleSources = ["examples/expo/src", "examples/shared/src"].map(
  (path) => resolve(root, path),
);

const sourcePaths = [...packagePaths.values(), ...exampleSources];

const projects = [
  ...directories.map((directory) => ({
    name: directory,
    source: resolve(root, "packages", directory, "src"),
  })),
  { name: "examples/expo", source: resolve(root, "examples/expo/src") },
  { name: "examples/shared", source: resolve(root, "examples/shared/src") },
];

export default defineConfig({
  plugins: [
    {
      name: "shift-workspace-source",
      resolveId(source, importer) {
        for (const [name, directory] of packagePaths) {
          if (source === name) {
            return resolve(directory, "index.ts");
          }

          const entry = resolve(
            directory,
            `${source.slice(name.length + 1)}.ts`,
          );

          if (source.startsWith(`${name}/`) && existsSync(entry)) {
            return entry;
          }
        }

        if (source.startsWith("src/")) {
          const directory = sourcePaths.find((path) =>
            importer?.startsWith(`${path}/`),
          );

          if (directory !== undefined) {
            const base = resolve(directory, source.slice(4));

            if (existsSync(`${base}.tsx`)) {
              return `${base}.tsx`;
            }

            return `${base}.ts`;
          }
        }

        return null;
      },
    },
  ],
  test: {
    globals: false,
    restoreMocks: true,
    // Worker-thread SQLite connections can be slow on a loaded CI machine.
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["packages/**/src/**/*.ts", "examples/shared/src/**/*.ts"],
      exclude: [
        "**/*.fixture.ts",
        "**/*.contracts.ts",
        "**/*.tear.ts",
        "**/types/**",
        "**/mock/**",
        "**/testing/**",
        "**/index.ts",
        "**/mock.ts",
        "**/testing.ts",
        "**/adapter.ts",
      ],
      reporter: ["text", "json-summary", "html"],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 85 },
    },
    projects: projects.map((project) => ({
      extends: true,
      resolve: {
        alias: [
          ...[...packagePaths].map(([name, directory]) => ({
            find: new RegExp(`^${name}$`),
            replacement: resolve(directory, "index.ts"),
          })),
          ...[...packagePaths].map(([name, directory]) => ({
            find: new RegExp(`^${name}/(.+)$`),
            replacement: `${directory}/$1.ts`,
          })),
        ],
        dedupe: ["react", "react-dom"],
      },
      test: {
        name: project.name,
        include: [`${project.source}/**/*.test.{ts,tsx}`],
        environment: project.name === "react" ? "jsdom" : "node",
      },
    })),
  },
});
