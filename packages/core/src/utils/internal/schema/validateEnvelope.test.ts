import { expect, test } from "vitest";

import type { StandardSchema } from "src/types/StandardSchema";
import { validateEnvelope } from "src/utils/internal/schema/validateEnvelope";

type Page = { page: number };

const record = () => {
  const received: Array<object | string | number | boolean | null | undefined> =
    [];

  const schema: StandardSchema<Page, Page> = {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value) => {
        received.push(value);

        return { value: { page: 1 } };
      },
    },
  };

  return { received, schema };
};

test("a captured envelope reaches the schema as it is, without a second capture", async () => {
  const { received, schema } = record();
  const value = { page: 1 };

  await validateEnvelope(schema, { kind: "json", value });

  expect(received).toHaveLength(1);
  expect(received[0]).toBe(value);
});

test("an absent envelope is validated as undefined", async () => {
  const { received, schema } = record();

  await validateEnvelope(schema, { kind: "absent" });

  expect(received).toEqual([undefined]);
});
