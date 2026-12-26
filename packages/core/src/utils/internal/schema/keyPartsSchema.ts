import * as z from "zod";

export const keyPartsSchema = z.array(
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
