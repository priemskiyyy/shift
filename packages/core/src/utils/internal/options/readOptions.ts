import * as z from "zod";

import type { ShiftOptions } from "src/types/ShiftOptions";
import type { TaskDefinition } from "src/types/TaskDefinition";
import {
  DEFAULT_CAPACITY,
  DEFAULT_CONCURRENCY,
} from "src/utils/constants/defaults";
import {
  MAXIMUM_CAPACITY,
  MAXIMUM_CONCURRENCY,
  NAME_LIMIT,
} from "src/utils/constants/limits";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { nameSchema } from "src/utils/internal/schema/nameSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { ShiftError } from "src/utils/ShiftError";

const concurrencySchema = z.number().int().min(1).max(MAXIMUM_CONCURRENCY);
const capacitySchema = z.number().int().min(1).max(MAXIMUM_CAPACITY);

type ReadOptionsInput = Pick<
  ShiftOptions<Record<string, TaskDefinition>>,
  "namespace" | "limits" | "retention"
>;

export const readOptions = (options: ReadOptionsInput) => {
  const namespace = parseOption(nameSchema, options.namespace, {
    code: "INVALID_CONFIGURATION",
    message: `The namespace must contain 1 to ${NAME_LIMIT} characters.`,
  });

  const concurrency = parseOption(
    concurrencySchema,
    options.limits?.concurrency ?? DEFAULT_CONCURRENCY,
    {
      code: "INVALID_CONFIGURATION",
      message: `limits.concurrency must be an integer from 1 to ${MAXIMUM_CONCURRENCY}.`,
    },
  );

  const capacity = parseOption(
    capacitySchema,
    options.limits?.capacity ?? DEFAULT_CAPACITY,
    {
      code: "INVALID_CONFIGURATION",
      message: `limits.capacity must be an integer from 1 to ${MAXIMUM_CAPACITY}.`,
    },
  );

  if (options.retention === undefined) {
    return { namespace, concurrency, capacity, retention: null };
  }

  const retention = toMilliseconds(
    options.retention.payload,
    "retention.payload",
  );

  if (retention < 1) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: "retention.payload must be at least 1 millisecond.",
    });
  }

  return { namespace, concurrency, capacity, retention };
};
