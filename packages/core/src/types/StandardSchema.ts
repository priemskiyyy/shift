import type { StandardIssue } from "src/types/StandardIssue";

/**
 * The Standard Schema v1 validation surface.
 *
 * @example
 * ```ts
 * task({ version: 1, input: z.string(), run });
 * ```
 */
export type StandardSchema<TInput, TOutput> = {
  "~standard": {
    version: 1;
    vendor: string;
    types?: { input: TInput; output: TOutput } | undefined;
    validate: (
      value: object | string | number | boolean | null | undefined,
    ) =>
      | { value: TOutput; issues?: undefined }
      | { issues: Iterable<StandardIssue> }
      | Promise<
          | { value: TOutput; issues?: undefined }
          | { issues: Iterable<StandardIssue> }
        >;
  };
};
