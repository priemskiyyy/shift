import fc from "fast-check";
import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";

import { canonicalJson } from "src/utils/internal/json/canonicalJson";
import { captureJson } from "src/utils/internal/json/captureJson";
import { encodeUtf8 } from "src/utils/internal/json/encodeUtf8";
import { fingerprint } from "src/utils/internal/json/fingerprint";

test("UTF-8 and fingerprints work without browser or Node globals in the runtime path", () => {
  const samples = ["ASCII", "café", "€", "🚀", "\ud800", "\udfff"];
  const encoded = samples.map((value) => new TextEncoder().encode(value));

  vi.stubGlobal("TextEncoder", undefined);

  try {
    samples.forEach((value, index) => {
      expect(encodeUtf8(value)).toEqual(encoded[index]);
    });

    const value = captureJson({ emoji: "🚀", key: [true, 1, null] });

    expect(fingerprint(value)).toBe(
      `v1:${createHash("sha256").update(canonicalJson(value)).digest("hex")}`,
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

test("JSON property order never changes the immutable submission fingerprint", () => {
  fc.assert(
    fc.property(
      fc.dictionary(
        fc.string({ maxLength: 20 }),
        fc.jsonValue({ maxDepth: 3 }),
      ),
      (input) => {
        const reversed = Object.fromEntries(Object.entries(input).reverse());

        expect(fingerprint(captureJson(input))).toBe(
          fingerprint(captureJson(reversed)),
        );
      },
    ),
    { numRuns: 100, seed: 0x51f7 },
  );
});

test("UTF-8 encoding matches TextEncoder at every width boundary and for arbitrary text", () => {
  const boundaries = [
    0x7f, 0x80, 0x7ff, 0x800, 0xd7ff, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000,
    0xfffd, 0xffff,
  ].map((point) => String.fromCharCode(point));

  const astral = [0x10000, 0x10ffff].map((point) =>
    String.fromCodePoint(point),
  );

  for (const text of [...boundaries, ...astral]) {
    expect(encodeUtf8(text)).toEqual(new TextEncoder().encode(text));
  }

  fc.assert(
    fc.property(fc.string({ unit: "binary" }), (text) => {
      expect(encodeUtf8(text)).toEqual(new TextEncoder().encode(text));
    }),
    { numRuns: 300, seed: 0x7f8 },
  );
});
