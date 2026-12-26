import type { JobQueryOptions } from "src/types/JobQueryOptions";
import { encodeKey } from "src/utils/internal/keys/encodeKey";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { querySchema } from "src/utils/internal/schema/querySchema";

/** Validates public query options. An owner arrives as parts and is stored encoded. */
export const parseQuery = (options: JobQueryOptions) => {
  const { owner, ...rest } = options;

  return parseOption(
    querySchema,
    {
      ...rest,
      ...(owner === undefined
        ? {}
        : {
            owner: {
              key: encodeKey(owner.key),
              generation: owner.generation,
            },
          }),
    },
    { code: "VALIDATION", message: "The job query is not valid." },
  );
};
