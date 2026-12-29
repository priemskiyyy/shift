import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  copyFile,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import ts from "typescript";

const execute = promisify(execFile);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const directories = [
  "core",
  "react",
  "devtools",
  "adapters/sqlite",
  "adapters/expo-sqlite",
  "adapters/op-sqlite",
  "adapters/expo-background-task",
  "adapters/react-native",
];

const temporary = await mkdtemp(join(tmpdir(), "shift-packed-"));
const artifacts = join(root, ".artifacts", "packages");

// The oldest TypeScript that docs/getting-started.md promises, the one before 6, and the two that are maintained.
const COMPILERS = {
  "typescript-5.4": "5.4.5",
  "typescript-5.8": "5.8.3",
  "typescript-6": "6.0.3",
  "typescript-7": "7.1.2",
};

const OLDEST = "typescript-5.4";

const dependencies = {
  ...Object.fromEntries(
    Object.entries(COMPILERS).map(([alias, version]) => [
      alias,
      `npm:typescript@${version}`,
    ]),
  ),
  react: "19.2.3",
  "@types/react": "19.2.17",
  zod: "4.6.6",
};

await rm(join(root, ".artifacts", "release"), { recursive: true, force: true });
await mkdir(artifacts, { recursive: true });

try {
  for (const directory of directories) {
    const path = join(root, "packages", directory);

    const manifest = JSON.parse(
      await readFile(join(path, "package.json"), "utf8"),
    );

    const destination = join(
      temporary,
      "archives",
      directory.replaceAll("/", "-"),
    );

    await mkdir(destination, { recursive: true });
    execFileSync("pnpm", ["exec", "publint", path, "--strict"], {
      cwd: root,
      stdio: "pipe",
    });
    execFileSync("pnpm", ["pack", "--pack-destination", destination], {
      cwd: path,
      stdio: "pipe",
    });

    const archive = (await readdir(destination)).find((name) =>
      name.endsWith(".tgz"),
    );

    if (archive === undefined) {
      throw new Error(`No packed archive for ${manifest.name}.`);
    }

    dependencies[manifest.name] = `file:${join(destination, archive)}`;

    const staged = join(
      root,
      ".artifacts",
      "release",
      manifest.name.replace("@priemskiyyy/", ""),
    );

    await mkdir(staged, { recursive: true });
    await copyFile(join(destination, archive), join(staged, archive));
    await writeFile(
      join(staged, "SHA256SUMS"),
      `${createHash("sha256")
        .update(await readFile(join(staged, archive)))
        .digest("hex")}  ${archive}\n`,
    );

    for (const file of await readdir(join(path, "dist"))) {
      if (!file.endsWith(".d.ts")) {
        continue;
      }

      const code = await readFile(join(path, "dist", file), "utf8");

      const source = ts.createSourceFile(
        file,
        code,
        ts.ScriptTarget.Latest,
        true,
      );

      const visit = (node) => {
        if (
          [
            ts.SyntaxKind.AnyKeyword,
            ts.SyntaxKind.UnknownKeyword,
            ts.SyntaxKind.ReadonlyKeyword,
          ].includes(node.kind)
        ) {
          throw new Error(
            `A prohibited public type leaked into ${manifest.name}/${file}.`,
          );
        }

        if (
          ts.isTypeReferenceNode(node) &&
          ts.isIdentifier(node.typeName) &&
          ["Readonly", "ReadonlyArray", "ReadonlyMap", "ReadonlySet"].includes(
            node.typeName.text,
          )
        ) {
          throw new Error(
            `A readonly helper leaked into ${manifest.name}/${file}.`,
          );
        }

        ts.forEachChild(node, visit);
      };

      visit(source);
    }
  }

  const consumer = join(temporary, "consumer");

  await mkdir(consumer);
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify(
      {
        name: "shift-isolated-consumer",
        private: true,
        type: "module",
        dependencies,
      },
      null,
      2,
    ),
  );
  execFileSync(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--legacy-peer-deps",
      "--no-audit",
      "--no-fund",
    ],
    { cwd: consumer, stdio: "pipe", timeout: 120_000 },
  );
  // Noon is bundled, and its license has to go along with every copy.
  await access(
    join(consumer, "node_modules/@priemskiyyy/shift/dist/noon/LICENSE"),
  );
  await writeFile(
    join(consumer, "consumer.ts"),
    `
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, accepted, createMockQueue } from "@priemskiyyy/shift/mock";
import { z } from "zod";
import { devtools } from "@priemskiyyy/shift-devtools";
import { useJob, useShift, ShiftProvider } from "@priemskiyyy/shift-react";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";
import { sqlite } from "@priemskiyyy/shift-sqlite";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";

const jobs = new Shift({ namespace: "packed", runtime: createMockRuntime(), queue: createMockQueue(), tasks: {
  transform: task({ version: 1, input: z.string().transform(Number), output: z.string().transform(Number), run: (input) => String(input * 2) }),
} });
const inspector = devtools(jobs);
const queued = accepted(await jobs.task("transform").enqueue("21"));
await jobs.run();
const observed = await queued.read();
if (observed.status !== "ready" || observed.value.payload !== "available" || observed.value.state !== "succeeded" || observed.value.output !== 42) {
  throw new Error("The packed consumer did not execute and hydrate its typed result.");
}
observed.value.output.toFixed();
if (false) {
  // @ts-expect-error schema output is not enqueue input.
  jobs.task("transform").enqueue(21);
  // @ts-expect-error callers cannot invent a job result generic.
  jobs.job<number>("unchecked");
  // @ts-expect-error registry keys remain closed in emitted declarations.
  jobs.task("unregistered");
}
inspector.dispose();
await jobs.dispose();
for (const factory of [useJob, useShift, ShiftProvider, sqlite, expoSqlite, opSqlite, expoBackgroundTask, reactNativeRuntime]) {
  if (typeof factory !== "function") throw new Error("Missing package export.");
}
console.log("Packed consumer: success");
`,
  );

  const registry = Array.from(
    { length: 200 },
    (_, index) =>
      `entry${index}: task({ version: 1, input: z.object({ value: z.number() }), output: z.object({ status: z.literal("complete"), result: z.number() }), checkpoint: z.number(), run: async (input, context) => { await context.saveCheckpoint(input.value); return { status: "complete", result: input.value }; } }),`,
  ).join("\n");

  await writeFile(
    join(consumer, "large-registry.ts"),
    `
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, createMockQueue, accepted } from "@priemskiyyy/shift/mock";
import { z } from "zod";
const jobs = new Shift({ namespace: "large-registry", runtime: createMockRuntime(), queue: createMockQueue(), tasks: { ${registry} } });
const job = accepted(await jobs.task("entry199").enqueue({ value: 42 }));
const observed = await job.read();
if (observed.status === "ready" && observed.value.payload === "available" && observed.value.state === "succeeded") {
  const status: "complete" = observed.value.output.status;
  observed.value.output.result.toFixed();
  JSON.stringify(status);
}
// @ts-expect-error the registry remains closed even with 200 tasks.
jobs.task("entry200");
// @ts-expect-error schema input remains precise at the end of the registry.
jobs.task("entry199").enqueue({ value: "invalid" });
`,
  );

  // Module augmentation is program-wide, so a consumer that never registers its Shift is its own program.
  await writeFile(
    join(consumer, "react-unregistered.tsx"),
    `
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, createMockQueue } from "@priemskiyyy/shift/mock";
import { ShiftProvider, useShift } from "@priemskiyyy/shift-react";
import type { RegisteredShift } from "@priemskiyyy/shift-react";
const jobs = new Shift({ namespace: "unregistered", runtime: createMockRuntime(), queue: createMockQueue(), tasks: { work: task({ run: () => {} }) } });
// @ts-expect-error a typed Shift is refused until Register is augmented.
export const Root = () => <ShiftProvider shift={jobs}>{null}</ShiftProvider>;
// @ts-expect-error the same refusal through the alias.
export const registered: RegisteredShift = jobs;
export const Component = () => useShift().task("anything").id;
`,
  );

  const SHARED_OPTIONS = {
    target: "ES2022",
    strict: true,
    skipLibCheck: false,
    lib: ["ES2022", "DOM", "DOM.Iterable"],
  };

  const compile = async ({ compiler, name, compilerOptions, include }) => {
    const config = `tsconfig-${name}.json`;

    await writeFile(
      join(consumer, config),
      JSON.stringify(
        { compilerOptions: { ...SHARED_OPTIONS, ...compilerOptions }, include },
        null,
        2,
      ),
    );

    try {
      const { stdout } = await execute(
        process.execPath,
        [
          join(consumer, "node_modules", compiler, "bin/tsc"),
          "-p",
          config,
          "--extendedDiagnostics",
        ],
        { cwd: consumer },
      );

      return stdout;
    } catch (error) {
      throw new Error(`${name} does not compile:\n${error.stdout}`, {
        cause: error,
      });
    }
  };

  const programs = Object.keys(COMPILERS).flatMap((compiler) =>
    ["Bundler", "NodeNext"].flatMap((resolution) =>
      // Most applications have it off, and it changes what a type accepts.
      [true, false].flatMap((exactOptionalPropertyTypes) => {
        const name = `${compiler}-${resolution}-${exactOptionalPropertyTypes ? "exact" : "loose"}`;

        const compilerOptions = {
          module: resolution === "Bundler" ? "ESNext" : "NodeNext",
          moduleResolution: resolution,
          exactOptionalPropertyTypes,
          noUncheckedIndexedAccess: true,
        };

        return [
          {
            compiler,
            name,
            compilerOptions: {
              ...compilerOptions,
              outDir: `output-${name}`,
            },
            include: ["consumer.ts", "large-registry.ts"],
          },
          {
            compiler,
            name: `${name}-unregistered`,
            compilerOptions: {
              ...compilerOptions,
              jsx: "react-jsx",
              noEmit: true,
            },
            include: ["react-unregistered.tsx"],
          },
        ];
      }),
    ),
  );

  // Older React Native templates still use classic resolution, which TypeScript 6 gave up. typesVersions keeps the subpath entries reachable.
  programs.push(
    ...[OLDEST, "typescript-5.8"].map((compiler) => ({
      compiler,
      name: `${compiler}-Node10`,
      compilerOptions: {
        module: "ES2022",
        moduleResolution: "Node10",
        esModuleInterop: true,
        noEmit: true,
      },
      include: ["consumer.ts"],
    })),
  );

  const count = programs.length;

  const work = async () => {
    for (let next = programs.shift(); next; next = programs.shift()) {
      const output = await compile(next);

      await writeFile(join(artifacts, `types-${next.name}.txt`), output);
    }
  };

  await Promise.all(Array.from({ length: availableParallelism() }, work));

  for (const resolution of ["Bundler", "NodeNext"]) {
    execFileSync(
      process.execPath,
      [join(consumer, `output-${OLDEST}-${resolution}-exact/consumer.js`)],
      { cwd: consumer, stdio: "pipe" },
    );
  }

  console.log(
    `Eight tarballs passed publint, declaration bans and ${count} isolated consumers on TypeScript ${Object.values(COMPILERS).join(", ")}.`,
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
