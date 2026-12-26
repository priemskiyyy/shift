import { keyPartsSchema } from "src/utils/internal/schema/keyPartsSchema";

/** The parts an `encodeKey` produced. The key comes from storage, so its shape is checked. */
export const decodeKey = (key: string) =>
  keyPartsSchema.parse(JSON.parse(decodeURIComponent(key.slice("v1:".length))));
