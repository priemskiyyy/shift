import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const toRestrictions = (entries) =>
  entries.map(([selector, message]) => ({ selector, message }));

const relativeImports = toRestrictions([
  [
    "ImportDeclaration[source.value=/^[.]/]",
    "Use src/... imports or public package imports.",
  ],
  [
    "ExportNamedDeclaration[source.value=/^[.]/]",
    "Use src/... imports for public exports.",
  ],
  [
    "ImportExpression[source.value=/^[.]/]",
    "Use src/... imports for dynamic imports.",
  ],
  [
    "TSImportType[source.value=/^[.]/]",
    "Use src/... imports for imported types.",
  ],
]);

const constructorConversions = toRestrictions([
  [
    ":matches(CallExpression, NewExpression)[callee.name='Number']",
    "Do not convert with Number(): parse text with Number.parseInt(value, 10) or Number.parseFloat(value).",
  ],
  [
    ":matches(CallExpression, NewExpression)[callee.name='String']",
    "Do not convert with String(): call value.toString() or write a template literal.",
  ],
  [
    ":matches(CallExpression, NewExpression)[callee.name='Boolean']",
    'Do not convert with Boolean(): compare explicitly, such as value !== null or text !== "".',
  ],
  [
    ":matches(CallExpression, NewExpression)[callee.name=/^(BigInt|Object)$/]",
    "Do not convert with BigInt() or Object(): write the literal you mean.",
  ],
  [
    "CallExpression:not([callee.object.name='expect'][callee.property.name='any']) > Identifier.arguments[name=/^(Number|String|Boolean|BigInt|Object)$/]",
    "Do not pass a constructor as a conversion callback: write the arrow, such as (part) => Number.parseInt(part, 10) or (value) => value !== null.",
  ],
]);

const styleSyntax = toRestrictions([
  [
    "TSAsExpression",
    "Do not use type assertions, including as const. Narrow the value, annotate the type, or use satisfies.",
  ],
  [
    "TSTypeAssertion",
    "Do not use type assertions. Narrow the value, annotate the type, or use satisfies.",
  ],
  ["TSNonNullExpression", "Narrow nullable values before using them."],
  [
    "TSUnknownKeyword",
    "Name the contract instead of unknown: a generic, a union or a parsed type.",
  ],
  ["TSEnumDeclaration", "Use a string union instead of an enum."],
  ["SwitchStatement", "Use explicit conditional dispatch."],
  [
    "UnaryExpression[operator='void']",
    "Handle promise completion and failures explicitly.",
  ],
  ["AssignmentExpression[operator='??=']", "Use explicit assignment."],
  ["AssignmentExpression[operator='||=']", "Use explicit assignment."],
  ["AssignmentExpression[operator='&&=']", "Use explicit assignment."],
  ["TSPropertySignature[readonly=true]", "Use mutable public property types."],
  ["TSIndexSignature[readonly=true]", "Use mutable index signatures."],
  ["PropertyDefinition[readonly=true]", "Use mutable property types."],
  ["TSParameterProperty[readonly=true]", "Use mutable property types."],
  [
    "TSMappedType[readonly]",
    "Do not add readonly mapped modifiers. Use the mutable type; published data is frozen at runtime.",
  ],
  ["TSTypeOperator[operator='readonly']", "Use mutable array types."],
  [
    "TSTypeReference[typeName.name=/^(Readonly|ReadonlyArray|ReadonlyMap|ReadonlySet|DeepReadonly)$/]",
    "Do not use readonly utility types. Use the mutable type; published data is frozen at runtime.",
  ],
  ["ExportAllDeclaration", "List public exports explicitly."],
  [
    "CallExpression[callee.property.name='map'][callee.object.callee.property.name='filter']",
    "Use one .flatMap() with early returns: return [] to skip, return [value] to keep.",
  ],
  [
    "CallExpression[callee.property.name='filter'][callee.object.callee.property.name='map']",
    "Use one .flatMap() with early returns: return [] to skip, return [value] to keep.",
  ],
  [
    "ReturnStatement > ConditionalExpression",
    "Return early from an if instead of returning a ternary.",
  ],
  [
    "ArrowFunctionExpression > ConditionalExpression.body",
    "Give the arrow a block that returns early from an if instead of a ternary body.",
  ],
  [
    "MemberExpression[property.name='throwIfAborted']",
    "React Native's AbortSignal has no throwIfAborted(): check signal.aborted.",
  ],
  [
    "MemberExpression[object.name='AbortSignal'][property.name=/^(abort|any|timeout)$/]",
    "React Native's AbortSignal has no static abort(), any() or timeout(): use an AbortController.",
  ],
  [
    "MemberExpression[property.name='reason'][object.property.name='signal']",
    "React Native's AbortSignal has no reason: reject with an error of your own.",
  ],
  [
    "MemberExpression[object.name='signal'][property.name='reason']",
    "React Native's AbortSignal has no reason: reject with an error of your own.",
  ],
  [
    "MemberExpression[object.name='structuredClone'], CallExpression[callee.name='structuredClone']",
    "Hermes has no structuredClone: copy the value explicitly.",
  ],
  [
    "CallExpression[callee.property.name=/^(toSorted|toReversed|toSpliced)$/]",
    "Hermes has no change-array-by-copy methods: copy, then sort.",
  ],
  [
    "MemberExpression[object.name='Object'][property.name='groupBy']",
    "Hermes has no Object.groupBy: reduce into a record.",
  ],
]);

const bannedSyntax = [...styleSyntax, ...constructorConversions];

const reexports = toRestrictions([
  [
    "ExportNamedDeclaration[source]",
    "Keep explicit re-exports at public package entry points only.",
  ],
]);

const clockReads = toRestrictions([
  [
    "MemberExpression[object.name='Date'][property.name='now']",
    "Read the time through the injected Shift runtime.",
  ],
  [
    "NewExpression[callee.name='Date'][arguments.length=0]",
    "Read the time through the injected Shift runtime.",
  ],
  [
    "CallExpression[callee.name='Date']",
    "Read the time through the injected Shift runtime.",
  ],
  [
    "MemberExpression[object.name='performance'][property.name='now']",
    "Read the time through the injected Shift runtime.",
  ],
  [
    "CallExpression[callee.name=/^(setTimeout|clearTimeout|setInterval|clearInterval)$/]",
    "Schedule through the injected Shift runtime.",
  ],
  [
    "MemberExpression[object.name='Math'][property.name='random']",
    "Draw randomness through the injected Shift runtime.",
  ],
  [
    "NewExpression[callee.name='AbortController']",
    "Create abort controllers through the injected Shift runtime.",
  ],
]);

const testFiles = [
  "**/*.test.{ts,tsx}",
  "**/*.fixture.ts",
  "**/*.tear.ts",
  "**/*.contracts.ts",
  "packages/adapters/sqlite/src/testing/**/*.ts",
];

const entries = [
  "**/src/index.ts",
  "packages/core/src/mock.ts",
  "packages/core/src/testing.ts",
  "packages/core/src/adapter.ts",
  "packages/adapters/sqlite/src/testing.ts",
];

const hostFiles = [
  "packages/adapters/react-native/src/reactNativeRuntime.ts",
  "packages/core/src/mock/**/*.ts",
];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "coverage/**",
      ".artifacts/**",
      "docs/.vitepress/cache/**",
      "docs/.vitepress/dist/**",
      "**/.expo/**",
      // Apps of their own, as an agent finds them.
      "evals/*/**",
      "examples/expo/ios/**",
      "examples/expo/android/**",
      "tools/device/ios/**",
      "tools/device/android/**",
      "**/metro.config.js",
      "**/uniwind-types.d.ts",
    ],
  },
  { linterOptions: { noInlineConfig: true } },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,ts,tsx}"],
    rules: {
      curly: ["error", "all"],
      "lines-between-class-members": ["error", "always"],
      "no-else-return": ["error", { allowElseIf: false }],
      "padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "*", next: ["const", "let"] },
        { blankLine: "always", prev: ["const", "let"], next: "*" },
        {
          blankLine: "any",
          prev: ["singleline-const", "singleline-let"],
          next: ["singleline-const", "singleline-let"],
        },
        { blankLine: "always", prev: "*", next: "block-like" },
        { blankLine: "always", prev: "block-like", next: "*" },
        { blankLine: "always", prev: "*", next: "return" },
      ],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-syntax": ["error", ...relativeImports, ...bannedSyntax],
    },
  },
  {
    files: ["packages/**/src/**/*.{ts,tsx}"],
    ignores: entries,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...relativeImports,
        ...bannedSyntax,
        ...reexports,
      ],
    },
  },
  {
    files: ["packages/**/src/**/*.{ts,tsx}"],
    ignores: [...entries, ...testFiles, ...hostFiles],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...relativeImports,
        ...bannedSyntax,
        ...reexports,
        ...clockReads,
      ],
    },
  },
  {
    files: ["packages/**/src/**/*.{ts,tsx}"],
    ignores: testFiles,
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            "expo-sqlite",
            "@op-engineering/op-sqlite",
            "expo-background-task",
            "expo-task-manager",
            "react-native",
            "@react-native-community/netinfo",
            "@priemskiyyy/reach",
          ].map((name) => ({
            name,
            allowTypeImports: true,
            message:
              "Inject the application-owned SDK through its structural contract.",
          })),
          patterns: [
            {
              group: ["vitest", "fast-check", "@testing-library/*", "node:*"],
              message: "Keep test and host imports out of runtime packages.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    ignores: [...testFiles, ...hostFiles],
    rules: {
      "no-restricted-globals": [
        "error",
        "window",
        "document",
        "localStorage",
        "fetch",
        "process",
        "Buffer",
        "crypto",
        "setTimeout",
        "setInterval",
        "clearTimeout",
        "clearInterval",
      ],
    },
  },
  {
    files: ["packages/react/**/*.{ts,tsx}", "examples/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Metro resolves the src/* alias from the app's tsconfig, so a package the app imports uses relative paths.
    files: ["examples/shared/src/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", ...bannedSyntax] },
  },
  {
    files: [
      "packages/react/src/types/Register.ts",
      "packages/react/src/types/Register.fixture.ts",
      "examples/expo/src/shift/Register.ts",
    ],
    rules: {
      "@typescript-eslint/consistent-type-definitions": "off",
      "@typescript-eslint/no-empty-object-type": "off",
    },
  },
  {
    files: ["**/*.{js,mjs}"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        URL: "readonly",
        Buffer: "readonly",
      },
    },
  },
);
