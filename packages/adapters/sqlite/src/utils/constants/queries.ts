/** The most states a job query may list and still read each state's own index range, merged; more states than this scan the namespace once. */
export const STATE_BRANCH_LIMIT = 4;
