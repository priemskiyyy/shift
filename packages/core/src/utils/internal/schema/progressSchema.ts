import * as z from "zod";

import {
  PROGRESS_MESSAGE_LIMIT,
  PROGRESS_UNIT_LIMIT,
} from "src/utils/constants/limits";

export const progressSchema = z
  .object({
    completed: z.number().nonnegative().optional(),
    total: z.number().nonnegative().optional(),
    fraction: z.number().min(0).max(1).optional(),
    unit: z.string().max(PROGRESS_UNIT_LIMIT).optional(),
    message: z.string().max(PROGRESS_MESSAGE_LIMIT).optional(),
  })
  .refine(
    (value) =>
      value.completed === undefined ||
      value.total === undefined ||
      value.completed <= value.total,
  );
