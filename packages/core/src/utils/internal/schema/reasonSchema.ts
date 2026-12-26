import * as z from "zod";

import { REASON_LIMIT } from "src/utils/constants/limits";

export const reasonSchema = z.string().min(1).max(REASON_LIMIT);
