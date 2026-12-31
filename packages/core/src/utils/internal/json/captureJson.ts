import type { JsonValue } from "src/types/JsonValue";
import { DEPTH_LIMIT, PAYLOAD_LIMIT } from "src/utils/constants/limits";
import { encodeUtf8 } from "src/utils/internal/json/encodeUtf8";
import { limitText } from "src/utils/internal/schema/limitText";
import { ShiftError } from "src/utils/ShiftError";

const invalid = (reason: string, path: string): never => {
  throw new ShiftError({
    code: "VALIDATION",
    message: `Expected bounded plain JSON data, but ${limitText(path)} ${reason}.`,
  });
};

const describe = <TValue>(value: TValue) => {
  if (value === undefined) {
    return "undefined";
  }

  return `a ${typeof value}`;
};

export const captureJson = <TValue>(
  value: TValue,
  maximum: number = PAYLOAD_LIMIT,
): JsonValue => {
  const ancestors = new Set<object>();
  let remaining = maximum;

  const capture = <TChild>(
    child: TChild,
    depth: number,
    path: string,
  ): JsonValue => {
    remaining -= 1;

    if (depth > DEPTH_LIMIT) {
      return invalid("is nested too deeply", path);
    }

    if (remaining < 0) {
      return invalid("is past the size limit", path);
    }

    if (child === null) {
      return null;
    }

    if (typeof child === "boolean") {
      return child;
    }

    if (typeof child === "string") {
      remaining -= child.length;

      if (remaining < 0) {
        return invalid("is past the size limit", path);
      }

      return child;
    }

    if (typeof child === "number") {
      if (!Number.isFinite(child)) {
        return invalid("is not a finite number", path);
      }

      if (child === 0) {
        return 0;
      }

      return child;
    }

    if (typeof child !== "object") {
      return invalid(`is ${describe(child)}, which JSON cannot hold`, path);
    }

    if (ancestors.has(child)) {
      return invalid("refers back to its own parent", path);
    }

    ancestors.add(child);

    try {
      if (Array.isArray(child)) {
        const result: JsonValue[] = [];

        if (child.length > remaining) {
          return invalid("is past the size limit", path);
        }

        if (Reflect.ownKeys(child).length !== child.length + 1) {
          return invalid("is a sparse array or has extra properties", path);
        }

        for (let index = 0; index < child.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(
            child,
            index.toString(),
          );

          if (descriptor === undefined || !("value" in descriptor)) {
            return invalid("is an accessor", `${path}[${index}]`);
          }

          result.push(
            capture(descriptor.value, depth + 1, `${path}[${index}]`),
          );
        }

        Object.freeze(result);

        return result;
      }

      const prototype: object | null = Object.getPrototypeOf(child);

      // Another realm, such as the one of fetch in a test with Jest, has an Object.prototype of its own.
      if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
        return invalid(
          "is not a plain object (a class instance or a Date)",
          path,
        );
      }

      const result: { [key: string]: JsonValue } = {};

      for (const key of Reflect.ownKeys(child)) {
        if (typeof key !== "string" || key === "__proto__") {
          return invalid("has a symbol or __proto__ key", path);
        }

        remaining -= key.length;

        const descriptor = Object.getOwnPropertyDescriptor(child, key);

        if (
          descriptor === undefined ||
          !("value" in descriptor) ||
          !descriptor.enumerable
        ) {
          return invalid("is an accessor or hidden", `${path}.${key}`);
        }

        // A property set to undefined is absent in JSON, as JSON.stringify treats it.
        if (descriptor.value === undefined) {
          continue;
        }

        Object.defineProperty(result, key, {
          value: capture(descriptor.value, depth + 1, `${path}.${key}`),
          enumerable: true,
        });
      }

      Object.freeze(result);

      return result;
    } finally {
      ancestors.delete(child);
    }
  };

  const result = capture(value, 0, "the value");
  const bytes = encodeUtf8(JSON.stringify(result)).length;

  if (bytes > maximum) {
    return invalid("is past the size limit once encoded", "the value");
  }

  return result;
};
