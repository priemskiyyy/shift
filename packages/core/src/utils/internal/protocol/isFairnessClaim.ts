import { FAIRNESS_INTERVAL } from "src/utils/constants/defaults";

/**
 * Whether the next claim in a namespace is its oldest-first refresh, given how
 * many claims it has made. The scan that picks candidates and the claim that
 * accepts one both ask, so they cannot disagree.
 *
 * @example
 * ```ts
 * isFairnessClaim(7); // true: the eighth claim takes the oldest job
 * ```
 */
export const isFairnessClaim = (claims: number): boolean =>
  (claims + 1) % FAIRNESS_INTERVAL === 0;
