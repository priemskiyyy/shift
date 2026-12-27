import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { workspace } from "./packages.mjs";

// Canon is a private package, so its rules come from a checkout of the owner: ASSAY_CANON=~/canon pnpm lint:canon

const checkout = process.env.ASSAY_CANON;

if (checkout === undefined) {
  console.error(
    "Set ASSAY_CANON to a built checkout of priemskiyyy/canon, for example ASSAY_CANON=~/canon pnpm lint:canon",
  );
  process.exit(1);
}

const entry = path.join(checkout, "packages/eslint-config/dist/configs.js");

if (!existsSync(entry)) {
  console.error(`${entry} does not exist. Build Canon first: pnpm build`);
  process.exit(1);
}

const { base, formatting, library, node, typeChecked, typescript } =
  await import(pathToFileURL(entry).href);

const sources = ["packages/**/src/**/*.{ts,tsx}"];

const FIXABLE = ["@typescript-eslint/array-type"];

const eslint = new ESLint({
  cwd: workspace,
  // Only what cannot change a meaning. The other fixes rewrite types that users extend.
  fix:
    process.argv.includes("--fix") &&
    (({ ruleId }) => FIXABLE.includes(ruleId)),
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: [
        "**/dist/**",
        "**/node_modules/**",
        ".artifacts/**",
        "coverage/**",
        // Apps of their own, as an agent finds them.
        "evals/*/**",
        "docs/.vitepress/**",
        // Generated or read by the tools of Expo.
        "**/.expo/**",
        "examples/expo/{ios,android}/**",
        "**/metro.config.js",
        "**/uniwind-types.d.ts",
        "scripts/snippets.ambient.d.ts",
        // Wrong on purpose.
        "**/*.contracts.{ts,tsx}",
      ],
    },
    ...base,
    ...typescript(),
    ...typeChecked({ tsconfigRootDir: workspace, files: sources }),
    ...library({
      files: sources,
      entryPoints: [
        "packages/*/src/index.ts",
        "packages/adapters/*/src/index.ts",
        "packages/core/src/{mock,testing,adapter}.ts",
        "packages/adapters/sqlite/src/testing.ts",
      ],
    }),
    ...node({ files: ["scripts/**/*.mjs", "evals/run.mjs", "*.config.js"] }),
    formatting,
    {
      // The ESLint of the repository allows no inline comment to switch a rule off, so there is none to look at.
      linterOptions: { reportUnusedDisableDirectives: "off" },
      rules: {
        // CONTRIBUTING.md has an order of its own: packages first, then src/ with types before values.
        "import-x/order": "off",
        // The names were there before Canon, and `closed` or `committing` read well without a prefix.
        "@typescript-eslint/naming-convention": "off",
        // `unknown` is not allowed here, so a caught value is an Error or a type parameter.
        "@typescript-eslint/use-unknown-in-catch-callback-variable": "off",
        "@typescript-eslint/no-unnecessary-type-parameters": "off",
        // A flow or a signal changes while something is awaited, which the types do not follow. And a union ends in assertUnreachable, where the last member is known already.
        "@typescript-eslint/no-unnecessary-condition": "off",
        // What a function says that it returns is what the packed types say, whatever the code does later.
        "canon/no-unnecessary-type-annotations": "off",
        // Async, so that a driver that throws at once is a rejection like every other one.
        "@typescript-eslint/require-await": "off",
        // Hermes has no toSorted. What is sorted or cut is always a copy.
        "canon/no-array-mutation": "off",
        // Private helpers, each with one or two callers.
        "canon/no-boolean-parameters": "off",
        // The same behavior in other words, and shipped code is not rewritten for that.
        "@typescript-eslint/prefer-optional-chain": "off",
        "@typescript-eslint/consistent-indexed-object-style": "off",
        "@typescript-eslint/return-await": "off",
        "prefer-object-has-own": "off",
      },
    },
    {
      // They print what they found, and read files of this repository, which nobody else writes.
      files: ["scripts/**/*.mjs", "evals/run.mjs"],
      rules: {
        "no-console": "off",
        "regexp/no-contradiction-with-assertion": "off",
        "regexp/no-super-linear-backtracking": "off",
        "regexp/no-unused-capturing-group": "off",
        "regexp/use-ignore-case": "off",
      },
    },
    {
      // Neither side rejects: a read answers with a snapshot, and the drains are settled before.
      files: [
        "packages/core/src/utils/internal/handles/JobHandle.ts",
        "packages/core/src/utils/internal/runtime/Runner.ts",
      ],
      rules: { "@typescript-eslint/no-floating-promises": "off" },
    },
    {
      // `null` is the answer there: nobody can read the record, and the caller says what follows from that.
      files: [
        "packages/core/src/utils/internal/commands/releaseExpiredSlot.ts",
        "packages/core/src/utils/internal/handles/TaskHandle.ts",
      ],
      rules: { "canon/no-swallowed-errors": "off" },
    },
    {
      // The schemas of Zod are functions without a `this`, and what JSON.parse gives goes straight into one.
      files: ["packages/adapters/sqlite/src/utils/createTransaction.ts"],
      rules: {
        "@typescript-eslint/unbound-method": "off",
        "@typescript-eslint/no-unsafe-argument": "off",
      },
    },
    {
      // It copies whatever a caller hands over, one checked value at a time.
      files: ["packages/core/src/utils/internal/json/captureJson.ts"],
      rules: { "@typescript-eslint/no-unsafe-assignment": "off" },
    },
    {
      // Declaration merging needs an interface.
      files: ["packages/react/src/types/Register.ts"],
      rules: {
        "canon/no-interfaces": "off",
        "@typescript-eslint/no-empty-object-type": "off",
      },
    },
    {
      // Only the fields that every variant has are taken, and the type is public.
      files: ["packages/devtools/src/types/DevtoolsJob.ts"],
      rules: { "canon/prefer-distributive-union-utilities": "off" },
    },
    {
      // Haptics are decoration, and a device without them is no failure.
      files: ["examples/expo/src/utils/haptic.ts"],
      rules: { "canon/no-swallowed-errors": "off" },
    },
    {
      // A process of its own, which speaks over stdout.
      files: ["packages/adapters/sqlite/src/processChild.fixture.mjs"],
      languageOptions: { globals: { process: "readonly" } },
      rules: { "no-console": "off", "no-promise-executor-return": "off" },
    },
    {
      files: [
        "**/*.test.{ts,tsx}",
        "**/*.fixture.ts",
        "packages/core/src/{mock,testing}/**/*.ts",
        "packages/adapters/sqlite/src/testing/**/*.ts",
      ],
      rules: {
        // An untyped value comes from JSON.parse, because casts are not allowed.
        "@typescript-eslint/no-unsafe-argument": "off",
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-return": "off",
        // They swallow what is not under test, and write a value as text to compare it.
        "canon/no-swallowed-errors": "off",
        "canon/no-partial-union-checks": "off",
        "@typescript-eslint/no-base-to-string": "off",
        "@typescript-eslint/no-unnecessary-boolean-literal-compare": "off",
        "@typescript-eslint/no-useless-default-assignment": "off",
        "@typescript-eslint/restrict-template-expressions": "off",
        "import-x/no-duplicates": "off",
        "no-console": "off",
        "no-promise-executor-return": "off",
        "prefer-object-spread": "off",
        "regexp/use-ignore-case": "off",
      },
    },
  ],
});

const results = await eslint.lintFiles(["."]);

await ESLint.outputFixes(results);

const { format } = await eslint.loadFormatter("stylish");
const output = await format(results);

if (output !== "") {
  console.log(output);
}

if (
  results.some(
    ({ errorCount, warningCount }) => errorCount > 0 || warningCount > 0,
  )
) {
  process.exit(1);
}

console.log(`${results.length} files follow Canon.`);
