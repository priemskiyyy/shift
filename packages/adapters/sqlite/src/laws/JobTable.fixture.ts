import type { Order, Person, Step } from "src/laws/Act.fixture";
import {
  CAPACITY,
  DEFERRED,
  LEASE,
  RETRY,
  RETRY_AFTER,
  SHORTEST_WAIT,
  STALLS,
  START,
} from "src/laws/constants.fixture";

type State =
  | "queued"
  | "blocked"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired"
  | "quarantined";

type Owner = { person: Person; generation: number };

type Lease = { turn: number; expires: number; revision: number | null };

type Row = {
  order: Order;
  /** What its task asked for when it was enqueued. */
  maxRetries: number;
  owner: Owner | null;
  state: State;
  /** Why it waits, why it was cancelled, or the code of its error. */
  reason: string | null;
  eligible: number;
  expires: number | null;
  settled: number | null;
  executions: number;
  failures: number;
  interruptions: number;
  yields: number;
  stalls: number;
  outcome: "not-started" | "unknown" | "reported-complete";
  checkpoint: number;
  /** The checkpoint it had when its lease began. */
  claimed: number;
  lease: Lease | null;
  isCancelRequested: boolean;
};

export type EnqueueSaid =
  { status: "accepted"; job: number } | { status: "rejected"; code: string };

const OVER: State[] = ["succeeded", "failed", "cancelled", "expired"];

const isOver = (row: Row) => OVER.includes(row.state);

const isWaiting = (row: Row) =>
  row.state === "queued" || row.state === "blocked";

/**
 * The simple truth: a table of jobs, in memory, with one state each. It is written from docs/tasks.md,
 * docs/storage.md, docs/ownership.md and docs/lifecycle.md, each rule where it stands there, and knows
 * nothing of revisions, transactions and scans.
 */
export class JobTable {
  rows: Row[] = [];

  now = START;

  maxRetries = RETRY.maxRetries;

  #owners: Record<Person, { generation: number; state: string }> = {
    ada: { generation: 0, state: "none" },
    bob: { generation: 0, state: "none" },
  };

  #revisions: Record<Person, number> = { ada: 0, bob: 0 };

  #requests = new Map<string, { job: number; said: string }>();

  #slots = new Map<string, number>();

  #turns = 0;

  generation = (person: Person) => this.#owners[person].generation;

  /** docs/ownership.md, "Generations". Answers with the code of the refusal, or null. */
  change = (
    person: Person,
    action: "activate" | "pause" | "resume" | "revoke",
  ): string | null => {
    const owner = this.#owners[person];

    if (owner.state === "none" && action !== "activate") {
      return "OWNER_CONFLICT";
    }

    if (action === "activate" && owner.state === "paused") {
      return "OWNER_CONFLICT";
    }

    const next = { activate: "active", pause: "paused", resume: "active" };

    if (action === "revoke") {
      // Whoever signs in afterwards has another generation.
      this.#owners[person] = {
        generation: owner.generation + 1,
        state: "none",
      };
      this.#revisions[person] += 1;

      return null;
    }

    if (owner.state !== next[action]) {
      owner.state = next[action];
      this.#revisions[person] += 1;
    }

    return null;
  };

  /** docs/tasks.md, "Enqueue" and "The three answers". */
  enqueue = (order: Order, said: string): EnqueueSaid => {
    const owner =
      order.person === null
        ? null
        : {
            person: order.person,
            generation: this.#owners[order.person].generation,
          };

    // Request ids and deduplication are scoped to the owner generation.
    const scope = owner === null ? "" : `${owner.person} ${owner.generation}`;
    const request = `${scope}/${order.request}`;
    const known = this.#requests.get(request);

    if (order.request !== null && known !== undefined) {
      if (known.said !== said) {
        return { status: "rejected", code: "SUBMISSION_CONFLICT" };
      }

      return { status: "accepted", job: known.job };
    }

    if (
      order.person !== null &&
      this.#owners[order.person].state !== "active"
    ) {
      return { status: "rejected", code: "OWNER_CONFLICT" };
    }

    const held = this.#slots.get(scope);
    const holder = held === undefined ? undefined : this.rows[held];

    if (order.dedupe !== null && held !== undefined && holder !== undefined) {
      if (isWaiting(holder) && this.#isTooLate(holder)) {
        this.#end(holder, "expired", null);
      } else {
        if (
          holder.order.dedupe !== order.dedupe ||
          holder.order.steps.join() !== order.steps.join()
        ) {
          return { status: "rejected", code: "DEDUPE_CONFLICT" };
        }

        this.#remember(order, request, { job: held, said });

        return { status: "accepted", job: held };
      }
    }

    // Quarantined jobs count too.
    if (this.rows.filter((row) => !isOver(row)).length >= CAPACITY) {
      return { status: "rejected", code: "CAPACITY" };
    }

    const job = this.rows.length;

    this.rows.push({
      order,
      maxRetries: this.maxRetries,
      owner,
      state: "queued",
      reason: "new",
      eligible: this.now + order.delay,
      expires: order.expires === null ? null : this.now + order.expires,
      settled: null,
      executions: 0,
      failures: 0,
      interruptions: 0,
      yields: 0,
      stalls: 0,
      outcome: "not-started",
      checkpoint: 0,
      claimed: 0,
      lease: null,
      isCancelRequested: false,
    });

    this.#remember(order, request, { job, said });

    if (order.dedupe !== null) {
      this.#slots.set(scope, job);
    }

    return { status: "accepted", job };
  };

  /** docs/lifecycle.md, "Opportunities": what lost its lease comes back, then everything that may run does. Answers which jobs ran, and which ones a pass that found no place may have looked at. */
  run = (): { ran: number[]; reached: number[] } => {
    this.#recover();

    // docs/ownership.md, "Generations": a pass does not come to a job of a paused owner.
    const reached = this.rows.filter(
      (row) =>
        isWaiting(row) && row.eligible <= this.now && !this.#isPaused(row),
    );

    // limits.concurrency is 1, and a job of another process has the place. How far the scan came is up to its order.
    if (this.#hasLiveLease()) {
      return { ran: [], reached: reached.map((row) => this.rows.indexOf(row)) };
    }

    const ran: number[] = [];

    for (const row of reached) {
      if (this.#turnAway(row)) {
        continue;
      }

      this.#begin(row);
      ran.push(this.rows.indexOf(row));
      this.#finish(row, row.order.steps[row.executions - 1] ?? "succeed");
    }

    return { ran, reached: [] };
  };

  /** A pass that found no place came to this job, and settled it if it can never start again. */
  look = (job: number) => {
    const row = this.rows[job];

    if (row !== undefined) {
      this.#turnAway(row);
    }
  };

  /** docs/storage.md, "Leases and recovery": a claim by a process that dies while its handler runs. */
  die = (job: number, saves: boolean): number | null => {
    const row = this.rows[job];

    if (row === undefined || !isWaiting(row) || row.eligible > this.now) {
      return null;
    }

    if (this.#turnAway(row) || this.#isPaused(row) || this.#hasLiveLease()) {
      return null;
    }

    const turn = this.#begin(row);

    if (saves) {
      row.checkpoint += 1;
    }

    return turn;
  };

  /** A replaced or expired execution cannot settle. Answers whether it could. */
  wake = (turn: number): boolean => {
    const row = this.rows.find(({ lease }) => lease?.turn === turn);

    if (row?.lease === null || row === undefined) {
      return false;
    }

    if (row.lease.expires <= this.now) {
      return false;
    }

    if (!this.#lostAuthority(row)) {
      this.#finish(row, "succeed");
    }

    return true;
  };

  /** docs/tasks.md, "Interruptions": leaving the foreground never counts, however long the process slept. Answers whether it still had the job. */
  giveBack = (turn: number): boolean => {
    const row = this.rows.find(({ lease }) => lease?.turn === turn);

    if (row === undefined) {
      return false;
    }

    if (!this.#lostAuthority(row)) {
      this.#interrupt(row, false);
    }

    return true;
  };

  /** docs/lifecycle.md, "Jobs". */
  cancel = (job: number): string => {
    const row = this.rows[job];

    if (row === undefined) {
      return "missing";
    }

    if (isOver(row)) {
      return "already-settled";
    }

    if (row.state === "running") {
      row.isCancelRequested = true;

      return "requested";
    }

    this.#end(row, "cancelled", "user-request");

    if (row.executions > 0) {
      return "cancelled-after-invocation";
    }

    return "cancelled-before-start";
  };

  describe = () =>
    this.rows.map((row) => ({
      state: row.state,
      reason: row.reason,
      eligible: isOver(row) ? null : row.eligible,
      settled: row.settled,
      executions: row.executions,
      failures: row.failures,
      interruptions: row.interruptions,
      yields: row.yields,
      stalls: isOver(row) ? null : row.stalls,
      outcome: row.outcome,
      checkpoint: row.checkpoint,
      owner:
        row.owner === null
          ? null
          : `${row.owner.person} ${row.owner.generation}`,
    }));

  #remember = (
    order: Order,
    request: string,
    known: { job: number; said: string },
  ) => {
    if (order.request !== null) {
      this.#requests.set(request, known);
    }
  };

  #isTooLate = (row: Row) => row.expires !== null && row.expires <= this.now;

  #isRevoked = ({ owner }: Row) =>
    owner !== null &&
    owner.generation !== this.#owners[owner.person].generation;

  /** The owner is paused, so the job waits. */
  #isPaused = (row: Row) =>
    row.owner !== null &&
    !this.#isRevoked(row) &&
    this.#owners[row.owner.person].state === "paused";

  #hasLiveLease = () =>
    this.rows.some(({ lease }) => lease !== null && lease.expires > this.now);

  /** What a claim does to a job that can never start again. */
  #turnAway = (row: Row) => {
    if (!isWaiting(row)) {
      return false;
    }

    if (this.#isTooLate(row)) {
      this.#end(row, "expired", null);

      return true;
    }

    if (this.#isRevoked(row)) {
      this.#end(row, "cancelled", "owner-revoked");

      return true;
    }

    return false;
  };

  #begin = (row: Row) => {
    this.#turns += 1;
    row.state = "running";
    row.reason = null;
    row.executions += 1;
    row.outcome = "unknown";
    row.claimed = row.checkpoint;
    row.lease = {
      turn: this.#turns,
      expires: this.now + LEASE,
      revision: row.owner === null ? null : this.#revisions[row.owner.person],
    };

    // `join-pending` releases its slot when the job is claimed.
    if (row.order.dedupe === "join-pending") {
      this.#release(row);
    }

    return this.#turns;
  };

  #release = (row: Row) => {
    for (const [scope, job] of this.#slots) {
      if (this.rows[job] === row) {
        this.#slots.delete(scope);
      }
    }
  };

  #end = (row: Row, state: State, reason: string | null) => {
    row.state = state;
    row.reason = reason;
    row.settled = this.now;
    row.lease = null;
    this.#release(row);
  };

  #requeue = (
    row: Row,
    options: { state: "queued" | "blocked"; reason: string; wait: number },
  ) => {
    row.state = options.state;
    row.reason = options.reason;
    row.eligible = this.now + Math.max(SHORTEST_WAIT, options.wait);
    row.lease = null;
  };

  /** docs/tasks.md, "Interruptions". */
  #interrupt = (row: Row, isStall: boolean) => {
    row.interruptions += 1;

    if (row.checkpoint > row.claimed) {
      row.stalls = 0;
    } else if (isStall) {
      row.stalls += 1;
    }

    this.#requeue(row, {
      state: "queued",
      reason: "interruption-recovery",
      wait: SHORTEST_WAIT,
    });

    if (row.stalls >= STALLS) {
      row.state = "quarantined";
      row.reason = "NO_PROGRESS";
    }
  };

  /** docs/ownership.md: the settlement is converted instead of recorded. Answers whether it was. */
  #lostAuthority = (row: Row) => {
    if (row.isCancelRequested) {
      this.#end(row, "cancelled", "user-request");

      return true;
    }

    if (this.#isRevoked(row)) {
      this.#end(row, "cancelled", "owner-revoked");

      return true;
    }

    if (
      row.owner !== null &&
      row.lease?.revision !== this.#revisions[row.owner.person]
    ) {
      this.#interrupt(row, false);

      return true;
    }

    return false;
  };

  #recover = () => {
    for (const row of this.rows) {
      if (row.state !== "running" || row.lease === null) {
        continue;
      }

      if (this.#lostAuthority(row)) {
        continue;
      }

      if (row.lease.expires <= this.now) {
        this.#interrupt(row, true);
        continue;
      }

      // docs/storage.md: no lease is longer than this, so the clock was set back since.
      row.lease.expires = Math.min(row.lease.expires, this.now + LEASE);
    }
  };

  /** docs/tasks.md, "Failures and retries". */
  #finish = (row: Row, step: Step) => {
    if (step === "succeed") {
      row.outcome = "reported-complete";
      this.#end(row, "succeeded", null);

      return;
    }

    row.stalls = 0;

    if (step === "yield" || step === "save-and-yield") {
      row.checkpoint += step === "yield" ? 0 : 1;
      row.yields += 1;
      this.#requeue(row, {
        state: "queued",
        reason: "continuation",
        wait: SHORTEST_WAIT,
      });

      return;
    }

    if (step === "defer") {
      this.#requeue(row, {
        state: "blocked",
        reason: "laws",
        wait: DEFERRED,
      });

      return;
    }

    row.failures += 1;

    if (step === "fail-for-good" || row.failures > row.maxRetries) {
      this.#end(row, "failed", "TASK_FAILED");

      return;
    }

    const backoff = Math.min(
      RETRY.max,
      RETRY.initial * 2 ** (row.failures - 1),
    );

    this.#requeue(row, {
      state: "queued",
      reason: "retry",
      wait: Math.max(backoff, step === "fail-until-later" ? RETRY_AFTER : 0),
    });

    if (row.expires !== null && row.eligible >= row.expires) {
      this.#end(row, "expired", null);
    }
  };
}
