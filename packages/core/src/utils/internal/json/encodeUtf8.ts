// Portable UTF-8 without browser globals. Lone surrogates use the Unicode
// replacement character, matching TextEncoder and JSON's wire encoding.
export const encodeUtf8 = (text: string): Uint8Array => {
  // No UTF-16 code unit takes more than three bytes.
  const bytes = new Uint8Array(text.length * 3);
  let length = 0;

  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);

    if (unit <= 0x7f) {
      bytes[length] = unit;
      length += 1;

      continue;
    }

    if (unit <= 0x7ff) {
      bytes[length] = 0xc0 | (unit >> 6);
      bytes[length + 1] = 0x80 | (unit & 0x3f);
      length += 2;

      continue;
    }

    const next = text.charCodeAt(index + 1);

    if (unit >= 0xd800 && unit <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      const point = 0x10000 + ((unit - 0xd800) << 10) + (next - 0xdc00);

      bytes[length] = 0xf0 | (point >> 18);
      bytes[length + 1] = 0x80 | ((point >> 12) & 0x3f);
      bytes[length + 2] = 0x80 | ((point >> 6) & 0x3f);
      bytes[length + 3] = 0x80 | (point & 0x3f);
      length += 4;
      index += 1;

      continue;
    }

    // Any other surrogate is lone.
    const point = unit >= 0xd800 && unit <= 0xdfff ? 0xfffd : unit;

    bytes[length] = 0xe0 | (point >> 12);
    bytes[length + 1] = 0x80 | ((point >> 6) & 0x3f);
    bytes[length + 2] = 0x80 | (point & 0x3f);
    length += 3;
  }

  return bytes.slice(0, length);
};
