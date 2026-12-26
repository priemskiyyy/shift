import { ESLint } from "eslint";

const eslint = new ESLint();

const probes = [
  [
    "explicit any",
    "export type Bad = any;",
    "@typescript-eslint/no-explicit-any",
  ],
  ["unknown", "export type Bad = unknown;", "no-restricted-syntax"],
  [
    "readonly member",
    "export type Bad = { readonly id: string };",
    "no-restricted-syntax",
  ],
  [
    "readonly array",
    "export type Bad = readonly string[];",
    "no-restricted-syntax",
  ],
  [
    "readonly helper",
    "export type Bad = Readonly<{ id: string }>;",
    "no-restricted-syntax",
  ],
  [
    "void operator",
    "export const bad = () => { void Promise.resolve(); };",
    "no-restricted-syntax",
  ],
  ["assertion", "export const bad = 1 as number;", "no-restricted-syntax"],
  [
    "non-null assertion",
    "export const bad = (value?: string) => value!;",
    "no-restricted-syntax",
  ],
  ["enum", "export enum Bad { Value }", "no-restricted-syntax"],
  [
    "interface",
    "export interface Bad { id: string }",
    "@typescript-eslint/consistent-type-definitions",
  ],
  [
    "switch",
    "export const bad = (value: number) => { switch (value) { default: return 1; } };",
    "no-restricted-syntax",
  ],
  [
    "logical assignment",
    "export const bad = (value: number) => { value ||= 1; return value; };",
    "no-restricted-syntax",
  ],
  [
    "returned ternary",
    "export const bad = (value: boolean) => value ? 1 : 0;",
    "no-restricted-syntax",
  ],
  [
    "relative import",
    'import { thing } from "./thing"; export { thing };',
    "no-restricted-syntax",
  ],
  [
    "internal barrel",
    'export { thing } from "src/thing";',
    "no-restricted-syntax",
  ],
  [
    "provider runtime",
    'import * as SDK from "expo-sqlite"; export const bad = SDK;',
    "@typescript-eslint/no-restricted-imports",
  ],
  [
    "host clock",
    "export const bad = () => Date.now();",
    "no-restricted-syntax",
  ],
  [
    "host timer",
    "export const bad = () => setTimeout(() => {}, 10);",
    "no-restricted-globals",
  ],
  [
    "host randomness",
    "export const bad = () => Math.random();",
    "no-restricted-syntax",
  ],
  [
    "host abort controller",
    "export const bad = () => new AbortController();",
    "no-restricted-syntax",
  ],
  [
    "else after a guard",
    "export const bad = (value: number) => { if (value > 1) { return 1; } else if (value > 0) { return 2; } return 3; };",
    "no-else-return",
  ],
  [
    "browser fetch",
    'export const bad = () => fetch("/");',
    "no-restricted-globals",
  ],
  [
    "unsupported abort static",
    "export const bad = () => AbortSignal.timeout(1);",
    "no-restricted-syntax",
  ],
  [
    "unsupported clone",
    "export const bad = () => structuredClone({});",
    "no-restricted-syntax",
  ],
  [
    "Number conversion",
    "export const bad = (text: string) => Number(text);",
    "no-restricted-syntax",
  ],
  [
    "String conversion",
    "export const bad = (value: number) => String(value);",
    "no-restricted-syntax",
  ],
  [
    "Boolean conversion",
    "export const bad = (value: string) => Boolean(value);",
    "no-restricted-syntax",
  ],
  [
    "BigInt conversion",
    "export const bad = (value: number) => BigInt(value);",
    "no-restricted-syntax",
  ],
  [
    "constructor as callback",
    "export const bad = (values: string[]) => values.map(Number);",
    "no-restricted-syntax",
  ],
  ["as const", "export const bad = [1] as const;", "no-restricted-syntax"],
  [
    "angle-bracket assertion",
    "export const bad = <number>1;",
    "no-restricted-syntax",
  ],
  [
    "mapped readonly",
    "export type Bad = { readonly [Key in 'a']: string };",
    "no-restricted-syntax",
  ],
  ["export all", 'export * from "src/thing";', "no-restricted-syntax"],
  [
    "filter then map",
    "export const bad = (values: number[]) => values.filter((value) => value > 0).map((value) => value + 1);",
    "no-restricted-syntax",
  ],
  [
    "map then filter",
    "export const bad = (values: number[]) => values.map((value) => value + 1).filter((value) => value > 0);",
    "no-restricted-syntax",
  ],
  [
    "logical and assignment",
    "export const bad = (value: number) => { value &&= 1; return value; };",
    "no-restricted-syntax",
  ],
  [
    "nullish assignment",
    "export const bad = (value?: number) => { value ??= 1; return value; };",
    "no-restricted-syntax",
  ],
  [
    "arrow ternary body",
    "export const bad = (value: boolean) => [value].map((item) => item ? 1 : 0);",
    "no-restricted-syntax",
  ],
  [
    "copy-on-write array method",
    "export const bad = (values: number[]) => values.toSorted();",
    "no-restricted-syntax",
  ],
  [
    "Object.groupBy",
    "export const bad = () => Object.groupBy([1], () => 'a');",
    "no-restricted-syntax",
  ],
  [
    "abort reason",
    "export const bad = (signal: AbortSignal) => signal.reason;",
    "no-restricted-syntax",
  ],
  ["new Date", "export const bad = () => new Date();", "no-restricted-syntax"],
  [
    "class members without a blank line",
    "export class Bad { first = 1; second = 2; }",
    "lines-between-class-members",
  ],
  [
    "braceless if",
    "export const bad = (value: boolean) => { if (value) return 1; return 2; };",
    "curly",
  ],
  [
    "missing blank line before return",
    "export const bad = (value: number) => { const next = value + 1; return next; };",
    "padding-line-between-statements",
  ],
  [
    "runtime import used as a type",
    'import { Thing } from "src/thing"; export const bad: Thing | null = null;',
    "@typescript-eslint/consistent-type-imports",
  ],
  [
    "inline disable does not silence a rule",
    "// eslint-disable-next-line no-restricted-syntax\nexport const bad = 1 as number;",
    "no-restricted-syntax",
  ],
];

for (const [name, code, rule] of probes) {
  const results = await eslint.lintText(code, {
    filePath: "packages/core/src/lint-probe.ts",
  });

  if (
    !results.some((result) =>
      result.messages.some((message) => message.ruleId === rule),
    )
  ) {
    throw new Error(`Lint failed to reject ${name} with ${rule}.`);
  }
}

const positive = await eslint.lintText("export type Callback = () => void;\n", {
  filePath: "packages/core/src/lint-probe.ts",
});

if (positive.some((result) => result.errorCount !== 0)) {
  throw new Error("Void return types must remain allowed.");
}

const allowed = [
  [
    "a void return type",
    "export type Callback = () => void;\n",
    "packages/core/src/lint-probe.ts",
  ],
  [
    "expect.any with a constructor",
    'import { expect } from "vitest";\nexport const ok = () => expect(1).toEqual(expect.any(Number));\n',
    "packages/core/src/lint-probe.test.ts",
  ],
  [
    "a number parsed with parseInt",
    "export const ok = (text: string) => Number.parseInt(text, 10);\n",
    "packages/core/src/lint-probe.ts",
  ],
  [
    "a type import",
    'import type { Thing } from "src/thing";\n\nexport const ok: Thing | null = null;\n',
    "packages/core/src/lint-probe.ts",
  ],
];

for (const [name, code, filePath] of allowed) {
  const results = await eslint.lintText(code, { filePath });

  if (results.some((result) => result.errorCount !== 0)) {
    throw new Error(`Lint must allow ${name}.`);
  }
}

const registerLint = async (filePath) =>
  eslint.lintText("export interface Register {}\n", { filePath });

const registerAllowed = await registerLint(
  "packages/react/src/types/Register.ts",
);

if (registerAllowed.some((result) => result.errorCount !== 0)) {
  throw new Error(
    "The Register declaration-merging interface must be allowed.",
  );
}

const registerElsewhere = await registerLint(
  "packages/react/src/types/Other.ts",
);

if (
  !registerElsewhere.some((result) =>
    result.messages.some(
      (message) =>
        message.ruleId === "@typescript-eslint/consistent-type-definitions",
    ),
  )
) {
  throw new Error("Interfaces must stay rejected outside Register.");
}

const relativeImport = 'import { thing } from "./thing"; export { thing };\n';

const sharedRelative = await eslint.lintText(relativeImport, {
  filePath: "examples/shared/src/lint-probe.ts",
});

if (
  sharedRelative.some((result) =>
    result.messages.some(
      (message) => message.ruleId === "no-restricted-syntax",
    ),
  )
) {
  throw new Error("The shared example package must allow relative imports.");
}

console.log(
  `${probes.length} prohibited patterns rejected; ${allowed.length} allowed patterns, the Register interface and shared example imports accepted.`,
);
