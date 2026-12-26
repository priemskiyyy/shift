import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import type { JsonValue } from "src/types/JsonValue";
import { canonicalJson } from "src/utils/internal/json/canonicalJson";
import { encodeUtf8 } from "src/utils/internal/json/encodeUtf8";

export const fingerprint = (value: JsonValue) =>
  `v1:${bytesToHex(sha256(encodeUtf8(canonicalJson(value))))}`;
