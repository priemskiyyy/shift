import { NAME_LIMIT } from "src/utils/constants/limits";
import { identitySchema } from "src/utils/internal/schema/identitySchema";

export const nameSchema = identitySchema.max(NAME_LIMIT);
