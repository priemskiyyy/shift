import assert from "node:assert/strict";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const changelog = read("CHANGELOG.md");
const evidence = JSON.parse(read("compatibility.json"));
const SCOPE = "@priemskiyyy/";
const PEER_RANGE = ">=0.1.0-0 <0.2.0-0";

const packages = Object.fromEntries(
  ["packages", "packages/adapters"].flatMap((group) =>
    readdirSync(new URL(group, root))
      .filter((directory) =>
        existsSync(new URL(`${group}/${directory}/package.json`, root)),
      )
      .map((directory) => {
        const metadata = JSON.parse(read(`${group}/${directory}/package.json`));

        return [
          metadata.name.slice(SCOPE.length),
          { directory: `${group}/${directory}`, metadata },
        ];
      }),
  ),
);

for (const [short, { directory, metadata }] of Object.entries(packages)) {
  assert.equal(metadata.name, `${SCOPE}${short}`);
  assert.equal(metadata.license, "MIT", `${short} must be MIT licensed.`);
  assert.equal(
    metadata.sideEffects,
    false,
    `${short} must declare sideEffects false.`,
  );
  assert.equal(
    metadata.publishConfig?.access,
    "public",
    `${short} must publish publicly.`,
  );
  assert.equal(
    metadata.repository?.url,
    "git+https://github.com/priemskiyyy/shift.git",
  );
  assert.equal(metadata.repository?.directory, directory);
  assert.ok(metadata.bugs?.url, `${short} needs a bugs URL.`);
  assert.ok(metadata.homepage, `${short} needs a homepage.`);
  assert.deepEqual(
    Object.keys(metadata.exports["."]),
    ["types", "import", "default"],
    `${short} must export types, import and default.`,
  );

  const runtime = Object.keys(metadata.dependencies ?? {});

  assert.deepEqual(
    runtime,
    short === "shift" ? ["@noble/hashes", "zod"] : [],
    `${short} has unexpected runtime dependencies.`,
  );

  for (const name of Object.keys(metadata.peerDependencies ?? {})) {
    if (name.startsWith(SCOPE)) {
      assert.equal(
        metadata.peerDependencies[name],
        PEER_RANGE,
        `${short} must peer on ${name} with ${PEER_RANGE}.`,
      );
    }
  }

  assert.match(
    changelog,
    new RegExp(
      `^## ${metadata.name} ${metadata.version} - (Unreleased|\\d{4}-\\d{2}-\\d{2})$`,
      "m",
    ),
    `CHANGELOG.md has no entry for ${metadata.name} ${metadata.version}.`,
  );
}

// The pinned SDKs the docs and the native records name are the ones the
// workspace builds and tests against, so a dependency bump cannot leave them behind.
const workspace = JSON.parse(read("package.json")).devDependencies;

for (const [contract, name] of Object.entries({
  expo: "expo",
  reactNative: "react-native",
  expoSqlite: "expo-sqlite",
  backgroundTask: "expo-background-task",
  taskManager: "expo-task-manager",
  netInfo: "@react-native-community/netinfo",
  reach: "@priemskiyyy/reach",
  react: "react",
  opSqlite: "@op-engineering/op-sqlite",
})) {
  assert.equal(
    evidence.contracts[contract],
    workspace[name],
    `compatibility.json contracts.${contract} must match the workspace's ${name}.`,
  );
}

const required = [
  "ios-cold-start",
  "ios-expiration",
  "ios-natural-wake",
  "android-cold-start",
  "android-process-death",
  "android-natural-wake",
  "device-owner-isolation",
  "device-sqlite-engine",
  "device-op-sqlite-engine",
  "restore-binding",
];

const missing = required.filter((id) => {
  const record = evidence.native.find((entry) => entry.id === id);

  return (
    record?.status !== "verified" ||
    !record.artifact ||
    !record.device ||
    !record.os ||
    !record.date
  );
});

const tag = process.env.RELEASE_TAG;

if (tag === undefined) {
  console.log(
    `Release metadata is consistent for ${Object.keys(packages).length} packages. Native evidence missing for ${missing.length} of ${required.length} items; a stable release requires all of them (docs/verification.md).`,
  );
} else {
  const match =
    /^(?<short>.+)-v(?<version>\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(tag);

  assert.ok(
    match?.groups,
    `Release tag ${tag} must look like <package>-v<version>.`,
  );

  const { short, version } = match.groups;
  const target = packages[short];

  assert.ok(target, `No package named ${SCOPE}${short}.`);
  assert.equal(
    target.metadata.version,
    version,
    `Tag ${tag} does not match package.json.`,
  );

  const entry = new RegExp(
    `^## ${target.metadata.name} ${version} - (\\d{4}-\\d{2}-\\d{2})$`,
    "m",
  ).exec(changelog);

  assert.ok(
    entry,
    `The ${version} changelog entry for ${target.metadata.name} must be dated, not Unreleased.`,
  );
  assert.ok(
    new Date(entry[1]).getTime() <= Date.now(),
    "A changelog entry cannot be dated in the future.",
  );

  const prerelease = process.env.RELEASE_PRERELEASE === "true";

  assert.equal(
    prerelease,
    version.includes("-"),
    "A prerelease version must be published as a GitHub prerelease, and a stable one must not.",
  );

  if (!prerelease) {
    assert.equal(
      missing.length,
      0,
      `Stable release blocked: native evidence is missing for ${missing.join(", ")}. See docs/verification.md.`,
    );
  }

  if (process.env.GITHUB_OUTPUT !== undefined) {
    appendFileSync(process.env.GITHUB_OUTPUT, `package=${short}\n`);
  }

  console.log(`Verified ${target.metadata.name} ${version} for release.`);
}
