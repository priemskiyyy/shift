import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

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
  "adapters/netinfo",
];

const temporary = await mkdtemp(join(tmpdir(), "shift-packed-"));
const artifacts = join(root, ".artifacts", "packages");

const dependencies = {
  typescript: "5.8.3",
  react: "19.2.3",
  "@types/react": "19.2.17",
  zod: "4.1.12",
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
  await writeFile(
    join(consumer, "consumer.ts"),
    `
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, accepted, createMockQueue } from "@priemskiyyy/shift/mock";
import { z } from "zod";
import { devtools } from "@priemskiyyy/shift-devtools";
import { useJob, useShift, ShiftProvider } from "@priemskiyyy/shift-react";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import { netInfo } from "@priemskiyyy/shift-netinfo";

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
for (const factory of [useJob, useShift, ShiftProvider, expoSqlite, expoBackgroundTask, reactNativeRuntime, netInfo]) {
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

  for (const resolution of ["Bundler", "NodeNext"]) {
    const configuration = {
      compilerOptions: {
        target: "ES2022",
        module: resolution === "Bundler" ? "ESNext" : "NodeNext",
        moduleResolution: resolution,
        strict: true,
        exactOptionalPropertyTypes: true,
        noUncheckedIndexedAccess: true,
        skipLibCheck: false,
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        outDir: `output-${resolution}`,
      },
      include: ["consumer.ts", "large-registry.ts"],
    };

    const config = `tsconfig-${resolution}.json`;

    await writeFile(
      join(consumer, config),
      JSON.stringify(configuration, null, 2),
    );

    const output = execFileSync(
      process.execPath,
      [
        join(consumer, "node_modules/typescript/bin/tsc"),
        "-p",
        config,
        "--extendedDiagnostics",
      ],
      { cwd: consumer, encoding: "utf8" },
    );

    await writeFile(join(artifacts, `types-${resolution}.txt`), output);

    const unregistered = `tsconfig-${resolution}-unregistered.json`;

    await writeFile(
      join(consumer, unregistered),
      JSON.stringify(
        {
          compilerOptions: {
            ...configuration.compilerOptions,
            jsx: "react-jsx",
            noEmit: true,
          },
          include: ["react-unregistered.tsx"],
        },
        null,
        2,
      ),
    );
    execFileSync(
      process.execPath,
      [join(consumer, "node_modules/typescript/bin/tsc"), "-p", unregistered],
      { cwd: consumer, encoding: "utf8" },
    );
    execFileSync(
      process.execPath,
      [join(consumer, `output-${resolution}/consumer.js`)],
      { cwd: consumer, stdio: "pipe" },
    );
  }

  // Older React Native templates still use classic resolution; typesVersions keeps the subpath entries reachable.
  await writeFile(
    join(consumer, "tsconfig-Node10.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ES2022",
          moduleResolution: "Node10",
          esModuleInterop: true,
          strict: true,
          skipLibCheck: false,
          lib: ["ES2022", "DOM", "DOM.Iterable"],
          noEmit: true,
        },
        include: ["consumer.ts"],
      },
      null,
      2,
    ),
  );
  execFileSync(
    process.execPath,
    [
      join(consumer, "node_modules/typescript/bin/tsc"),
      "-p",
      "tsconfig-Node10.json",
    ],
    { cwd: consumer, encoding: "utf8" },
  );

  console.log(
    "Nine tarballs passed publint, declaration bans, isolated Bundler/NodeNext/Node10 consumers and provider-free imports.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
