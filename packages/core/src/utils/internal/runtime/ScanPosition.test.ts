import { expect, test } from "vitest";

import type { CandidateScan } from "src/types/CandidateScan";
import { SCAN_HEAD } from "src/utils/constants/defaults";
import { ScanPosition } from "src/utils/internal/runtime/ScanPosition";

const at = (
  sequence: number,
  order: CandidateScan["order"] = "oldest",
): CandidateScan => ({ priority: 0, eligible: 0, sequence, order });

const readTo = (position: ScanPosition, last: number) => {
  let scan: CandidateScan | null = null;

  for (let sequence = 1; sequence <= last; sequence += 1) {
    scan = position.advance("oldest", at(sequence));
  }

  return scan;
};

test("a pass goes on after its head where the last one stopped", () => {
  const position = new ScanPosition();

  readTo(position, SCAN_HEAD + 100);
  position.restart();
  expect(readTo(position, SCAN_HEAD - 1)).toEqual(at(SCAN_HEAD - 1));
  expect(position.advance("oldest", at(SCAN_HEAD))).toEqual(
    at(SCAN_HEAD + 100),
  );
});

test("a pass after one that came to the end reads on from its head", () => {
  const position = new ScanPosition();

  readTo(position, SCAN_HEAD + 100);
  expect(position.advance("oldest", null)).toBeNull();
  position.restart();
  expect(readTo(position, SCAN_HEAD)).toEqual(at(SCAN_HEAD));
});

test("a pass that is further than the last one does not go back", () => {
  const position = new ScanPosition();

  readTo(position, SCAN_HEAD);
  position.restart();

  for (let read = 1; read < SCAN_HEAD; read += 1) {
    position.advance("oldest", at(read * 2));
  }

  expect(position.advance("oldest", at(SCAN_HEAD * 2))).toEqual(
    at(SCAN_HEAD * 2),
  );
});

test("each order keeps a place of its own", () => {
  const position = new ScanPosition();

  readTo(position, SCAN_HEAD + 100);
  position.restart();

  for (let read = 1; read < SCAN_HEAD; read += 1) {
    position.advance("priority", at(read, "priority"));
  }

  expect(position.advance("priority", at(SCAN_HEAD, "priority"))).toEqual(
    at(SCAN_HEAD, "priority"),
  );
  position.restart();
  expect(readTo(position, SCAN_HEAD)).toEqual(at(SCAN_HEAD + 100));
});
