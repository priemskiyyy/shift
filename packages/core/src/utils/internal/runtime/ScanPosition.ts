import type { CandidateScan } from "src/types/CandidateScan";
import { SCAN_HEAD } from "src/utils/constants/defaults";
import { compareCandidates } from "src/utils/internal/protocol/compareCandidates";

type Order = CandidateScan["order"];

/**
 * Where earlier passes stopped. A pass reads the head of the queue first and
 * goes on from there, so a long row of jobs that cannot run never hides the
 * ones behind it.
 */
export class ScanPosition {
  #parked: Record<Order, CandidateScan | null> = {
    priority: null,
    oldest: null,
  };

  #read: Record<Order, number> = { priority: 0, oldest: 0 };

  /** A pass, or a scan that starts over, begins at the head. */
  restart = () => {
    this.#read = { priority: 0, oldest: 0 };
  };

  /** Notes that the scan of `order` came to `scan`, or to its end with `null`, and answers where it goes on. */
  advance = (order: Order, scan: CandidateScan | null) => {
    this.#read[order] += 1;

    if (scan === null) {
      this.#parked[order] = null;

      return null;
    }

    if (this.#read[order] < SCAN_HEAD) {
      return scan;
    }

    const parked = this.#parked[order];

    if (
      this.#read[order] === SCAN_HEAD &&
      parked !== null &&
      compareCandidates(scan, parked, order) < 0
    ) {
      return parked;
    }

    this.#parked[order] = scan;

    return scan;
  };
}
