import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Installs the lowest and the highest SDK version each adapter's peer range
// admits, plus the first version above it, into a scratch directory and
// type-checks the adapter's own `*.contracts.ts` against them. The workspace
// pins one version of each SDK, so without this the ranges in the manifests
// are claims. It needs the network and built packages, so it is not part of
// `check:release`. Run it before widening a range or releasing.
//
//   pnpm build && node scripts/verify-peer-contracts.mjs [adapter...]

const root = fileURLToPath(new URL("..", import.meta.url));
const selected = process.argv.slice(2);

// `members` are checked to be real types, not `any` from an unresolved import.
const adapters = [
  {
    name: "react-native",
    contracts: "reactNativeRuntime.contracts.ts",
    sdks: [{ name: "react-native", member: "AppState" }],
    companions: (version) => [
      "react@^19.1.0",
      version.startsWith("0.80") ? "@types/react@19.1.8" : "@types/react@19",
    ],
  },
  {
    name: "netinfo",
    contracts: "netInfo.contracts.ts",
    sdks: [{ name: "@react-native-community/netinfo", member: "default" }],
    companions: () => ["react-native@*", "react@^19.1.0", "@types/react@19"],
  },
  {
    name: "expo-sqlite",
    contracts: "expoSqlite.contracts.ts",
    sdks: [{ name: "expo-sqlite", member: "openDatabaseAsync" }],
    companions: () => [
      "expo@*",
      "react-native@*",
      "react@^19.1.0",
      "@types/react@19",
    ],
  },
  {
    name: "expo-background-task",
    contracts: "expoBackgroundTask.contracts.ts",
    sdks: [
      { name: "expo-background-task", member: "registerTaskAsync" },
      { name: "expo-task-manager", member: "defineTask" },
    ],
    companions: () => [
      "expo@*",
      "react-native@*",
      "react@^19.1.0",
      "@types/react@19",
    ],
  },
  {
    name: "op-sqlite",
    contracts: "opSqlite.contracts.ts",
    sdks: [{ name: "@op-engineering/op-sqlite", member: "open" }],
    companions: () => ["react-native@*", "react@^19.1.0", "@types/react@19"],
  },
];

const npm = (...args) =>
  execFileSync("npm", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

const manifestOf = (adapter) =>
  JSON.parse(
    readFileSync(
      path.join(root, "packages/adapters", adapter, "package.json"),
      "utf8",
    ),
  );

const compare = (left, right) => {
  const [a, b] = [left, right].map((version) =>
    version.split(".").map((part) => Number.parseInt(part, 10)),
  );

  return a.findIndex((part, index) => part !== b[index]) === -1
    ? 0
    : a[a.findIndex((part, index) => part !== b[index])] -
        b[a.findIndex((part, index) => part !== b[index])];
};

// The oldest and newest stable version a peer range admits, and the first
// stable version published after it, which the range excludes.
const endpoints = (name, range) => {
  const stable = JSON.parse(npm("view", name, "versions", "--json")).filter(
    (version) => !version.includes("-"),
  );

  const admitted = [
    JSON.parse(npm("view", `${name}@${range}`, "version", "--json")),
  ]
    .flat()
    .filter((version) => !version.includes("-"));

  const highest = admitted.at(-1);

  return {
    lowest: admitted[0],
    highest,
    "first excluded": stable.find(
      (version) =>
        compare(version, highest) > 0 &&
        Number.parseInt(version, 10) <= Number.parseInt(highest, 10) + 1,
    ),
  };
};

let failures = 0;

for (const adapter of adapters.filter(
  ({ name }) => selected.length === 0 || selected.includes(name),
)) {
  const manifest = manifestOf(adapter.name);

  const ranges = adapter.sdks.map((sdk) => ({
    ...sdk,
    range: manifest.peerDependencies[sdk.name],
    versions: endpoints(sdk.name, manifest.peerDependencies[sdk.name]),
  }));

  for (const label of ["lowest", "highest", "first excluded"]) {
    const [primary] = ranges;
    const version = primary.versions[label];

    if (version === undefined) {
      continue;
    }

    const lane = `${adapter.name} against ${primary.name}@${version} (${label} of ${primary.range})`;
    const scratch = mkdtempSync(path.join(tmpdir(), "shift-peers-"));

    try {
      writeFileSync(
        path.join(scratch, "package.json"),
        '{"name":"lane","private":true}',
      );
      npm(
        "install",
        "--prefix",
        scratch,
        "--ignore-scripts",
        "--legacy-peer-deps",
        "--no-audit",
        "--no-fund",
        `${primary.name}@${version}`,
        ...ranges
          .slice(1)
          .map(
            (sdk) =>
              `${sdk.name}@${sdk.versions[label] ?? sdk.versions.highest}`,
          ),
        ...adapter.companions(version),
        "typescript@5.8.3",
      );

      // The adapter's own sources are copied under the scratch directory, so
      // the SDK imports in its contracts resolve to what was just installed.
      const copy = path.join(scratch, "adapter");

      cpSync(path.join(root, "packages/adapters", adapter.name, "src"), copy, {
        recursive: true,
        filter: (file) => !/\.(test|fixture)\.ts$/.test(file),
      });
      writeFileSync(
        path.join(copy, "real.contracts.ts"),
        `${ranges.map((sdk, index) => `import * as sdk${index} from "${sdk.name}";\nexport const real${index}: 0 extends 1 & typeof sdk${index}.${sdk.member} ? never : true = true;`).join("\n")}\n`,
      );
      writeFileSync(
        path.join(scratch, "tsconfig.json"),
        JSON.stringify({
          extends: path.join(root, "tsconfig.json"),
          compilerOptions: {
            noEmit: true,
            types: [],
            noUnusedLocals: false,
            paths: {
              "src/*": ["./adapter/*"],
              vitest: [path.join(root, "node_modules/vitest")],
              "expo-crypto": [path.join(root, "node_modules/expo-crypto")],
              "@priemskiyyy/shift": [
                path.join(root, "packages/core/dist/index.d.ts"),
              ],
              "@priemskiyyy/shift/*": [
                path.join(root, "packages/core/dist/*.d.ts"),
              ],
              "@priemskiyyy/shift-sqlite": [
                path.join(root, "packages/adapters/sqlite/dist/index.d.ts"),
              ],
            },
          },
          include: [
            `adapter/${adapter.contracts}`,
            "adapter/real.contracts.ts",
          ],
        }),
      );
      execFileSync(
        path.join(scratch, "node_modules/.bin/tsc"),
        ["-p", scratch],
        {
          encoding: "utf8",
        },
      );
      process.stdout.write(`ok    ${lane}\n`);
    } catch (error) {
      // Beyond the range a failure is information, inside it a broken claim.
      const informational = label === "first excluded";

      failures += informational ? 0 : 1;
      process.stdout.write(
        `${informational ? "info" : "FAIL"}  ${lane}\n${error.stdout ?? error.message}\n`,
      );
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}

process.exit(failures === 0 ? 0 : 1);
