import type { JsonValue } from "src/types/JsonValue";

/**
 * Serializes JSON with sorted keys, so equal values always produce the same
 * text.
 *
 * @example
 * ```ts
 * canonicalJson({ b: 1, a: 2 }); // '{"a":2,"b":1}'
 * ```
 */
export const canonicalJson = (value: JsonValue): string => {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  const parts = Object.keys(value)
    .sort()
    .map(
      (key) => `${JSON.stringify(key)}:${canonicalJson(value[key] ?? null)}`,
    );

  return `{${parts.join(",")}}`;
};
