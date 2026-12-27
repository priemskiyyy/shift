import fc from "fast-check";

import type { Act, Order } from "src/laws/Act.fixture";

const HOUR = 3_600_000;
const YEAR = 365 * 24 * HOUR;

const steps: fc.Arbitrary<Order["steps"]> = fc.array(
  fc.constantFrom<Order["steps"][number][]>(
    "fail",
    "fail",
    "fail-for-good",
    "fail-until-later",
    "yield",
    "save-and-yield",
    "defer",
  ),
  { maxLength: 4 },
);

const order: fc.Arbitrary<Order> = fc.record({
  steps,
  person: fc.constantFrom(null, null, "ada", "bob"),
  priority: fc.constantFrom(0, 0, 5),
  delay: fc.constantFrom(0, 0, 0, 5000),
  // Each one ends after its delay, or it is refused before it is stored.
  expires: fc.constantFrom(null, null, null, 6000, 30_000),
  request: fc.constantFrom(null, null, "one", "two"),
  dedupe: fc.constantFrom(null, null, "join-pending", "join-active"),
});

const job = fc.nat({ max: 7 });
const person = fc.constantFrom("ada", "bob");

/** Whatever may happen, each about as often as a story needs it. */
export const anyAct: fc.Arbitrary<Act> = fc.oneof(
  { weight: 8, arbitrary: fc.record({ act: fc.constant("enqueue"), order }) },
  {
    weight: 1,
    arbitrary: fc.record({ act: fc.constant("enqueue-unheard"), order }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ act: fc.constant("enqueue-refused"), order }),
  },
  { weight: 9, arbitrary: fc.record({ act: fc.constant("run") }) },
  {
    weight: 1,
    arbitrary: fc.record({ act: fc.constant("run-in-background") }),
  },
  {
    weight: 9,
    arbitrary: fc.record({
      act: fc.constant("pass"),
      // One before, at and one after: a second, the backoff, a deadline and a lease.
      milliseconds: fc.constantFrom(
        999,
        1000,
        1001,
        5000,
        6000,
        20_000,
        30_000,
        59_999,
        60_000,
      ),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      act: fc.constant("jump"),
      milliseconds: fc.constantFrom(-YEAR, -HOUR, -1000, HOUR, YEAR),
    }),
  },
  { weight: 2, arbitrary: fc.record({ act: fc.constant("cancel"), job }) },
  {
    weight: 6,
    arbitrary: fc.record({
      act: fc.constantFrom(
        "activate",
        "activate",
        "activate",
        "pause",
        "resume",
        "revoke",
      ),
      person,
    }),
  },
  { weight: 1, arbitrary: fc.record({ act: fc.constant("restart") }) },
  {
    weight: 1,
    arbitrary: fc.record({
      act: fc.constant("update"),
      maxRetries: fc.constantFrom(0, 1, 5),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      act: fc.constant("die"),
      job,
      saves: fc.boolean(),
    }),
  },
  { weight: 2, arbitrary: fc.record({ act: fc.constant("wake") }) },
  { weight: 1, arbitrary: fc.record({ act: fc.constant("give-back") }) },
);
