import { z } from "zod";

import type { JobState } from "src/types/JobState";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredOwner } from "src/types/StoredOwner";
import type { TaskContext } from "src/types/TaskContext";
import type { QueueSession } from "src/utils/QueueSession";
import { createLossyQueue } from "src/laws/createLossyQueue.fixture";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { LEASE_DURATION } from "src/utils/constants/defaults";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { PermanentJobError } from "src/utils/PermanentJobError";
import { Shift } from "src/utils/Shift";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

/** Two processes over one storage: the application on the screen, and its headless twin. */
export type Which = "first" | "second";

export type RaceAct =
  | { op: "enqueue"; owned: boolean; via: Which }
  | { op: "start" | "stop" | "dispose" | "open"; which: Which }
  | { op: "active"; active: boolean }
  /** What the oldest or the newest handler that still works does next. */
  | {
      op: "handler";
      of: "oldest" | "newest";
      does: "return" | "throw" | "give up" | "yield" | "save";
    }
  | { op: "cancel"; job: "oldest" | "newest" }
  | { op: "sign out" | "sign in" | "pause" | "resume"; via: Which }
  /** Nothing that the first process asks its storage is answered until it is let go again. */
  | { op: "hold" | "let go" }
  | { op: "pass"; milliseconds: number }
  | { op: "jump"; milliseconds: number }
  /** The next commit happens, and nobody hears of it. */
  | { op: "lose" }
  /** Two calls in one breath. */
  | { op: "at once"; acts: RaceAct[] }
  /** Whoever is called there next does it itself: a handler before its first `await`, or a listener. */
  | { op: "inside"; at: Place; act: RaceAct };

/** Where Shift calls the application. */
export type Place =
  "handler" | "abort" | "diagnostic" | "status" | "job" | "owner";

type Handler = {
  job: string;
  which: Which;
  context: TaskContext<typeof checkpoint>;
  /** The session of ada that it works for, or null. */
  generation: string | null;
  answer: (does: "return" | "yield") => void;
  refuse: (error: Error) => void;
  /** Whose turn it was when it began. A pause, a sign-out, a cancellation and a later handler each begin another one. */
  epoch: string;
  /** When it began, on the clock that nobody sets. */
  began: number;
  /** How often the clock of the phone had been set forward by then. Each time ends the leases before it. */
  forwards: number;
};

type Seen = {
  state: JobState;
  revision: number;
  executions: number;
  checkpoint: number;
};

type Process = {
  jobs: Shift<ReturnType<Race["tasks"]>>;
  isDisposed: boolean;
  /** Its last start() is not taken back by a stop(). */
  isStarted: boolean;
  storage: { isOpen: boolean };
};

const checkpoint = z.object({ saves: z.number() });
const NAMESPACE = "race";
const HOUR = 3_600_000;

let races = 0;

/**
 * Two Shifts over one mock storage, and handlers, answers of the storage, people and clocks that come in any
 * order. Whatever the order was, the promises of docs/internals/architecture.md hold.
 */
export class Race {
  problems: string[] = [];

  labels = new Set<string>();

  /** How often a handler was called, for each job. */
  entries = new Map<string, number>();

  clock = createMockRuntime({ now: 1_000 * HOUR });

  #skew = 0;

  #forwards = 0;

  /** The furthest that the clock of the phone ever was. A clock that went back delays work, which storage.md says. */
  #furthest = 0;

  #storage = createLossyQueue();

  #name = `${NAMESPACE}-${(races += 1)}`;

  #observer: Promise<QueueSession>;

  #processes: Record<Which, Process>;

  #handlers: Handler[] = [];

  #returned = new Set<string>();

  #known = new Map<string, Seen>();

  #accepted = new Set<string>();

  #generation = 1;

  #signedOut = new Set<string>();

  /** The latest handler of each job. */
  #turns = new Map<string, number>();

  #cancelled = new Set<string>();

  /** How often a sign-out, a pause or a comeback of a person was done. */
  #changes = 0;

  #revisions = new Map<string, number>();

  /** Handlers that have lost their job, and whose own process knows it. */
  #told = new Set<Handler>();

  #gate: { promise: Promise<void>; open: () => void } | null = null;

  /** Done once, by whoever is called there next. */
  #inside: { at: Place; act: RaceAct } | null = null;

  constructor() {
    this.#observer = this.#storage.queue.open(this.#request);
    this.#processes = {
      first: this.#open("first"),
      second: this.#open("second"),
    };
  }

  act = async (act: RaceAct) => {
    const cut = act.op === "active" && !act.active ? this.#listWorking() : [];

    this.#perform(act);
    await this.#settle();
    await this.#check(act.op);

    if (cut.length === 0) {
      return;
    }

    const stored = await this.#read();

    // However long the phone slept before.
    if (
      stored.some(
        ({ id, lifecycle }) =>
          cut.includes(id) && lifecycle.state === "running",
      )
    ) {
      this.#blame("a run that the background cuts short gives its job back");
    }
  };

  /** Everything is let go, the clock is as far as it ever was, and time enough passes. Then nothing that was accepted may still wait. */
  finish = async () => {
    this.#gate?.open();
    this.#gate = null;
    this.#inside = null;
    this.#storage.keepNext();
    this.#forwards += this.#skew < this.#furthest ? 1 : 0;
    this.#skew = this.#furthest;
    this.clock.setAppState("active");

    for (const which of ["first", "second"] satisfies Which[]) {
      if (this.#processes[which].isDisposed) {
        this.#processes[which] = this.#open(which);
      }
    }

    this.#perform({ op: "sign in", via: "first" });
    this.#perform({ op: "resume", via: "first" });
    this.#perform({ op: "start", which: "first" });
    this.#perform({ op: "start", which: "second" });
    await this.#settle();

    for (let turn = 0; turn < 30; turn += 1) {
      for (const handler of [...this.#handlers]) {
        this.#answer(handler, "return");
      }

      await this.clock.advance(5000);
      await this.#settle();
    }

    await this.#check("finish");

    const waiting = (await this.#read()).filter(
      ({ lifecycle }) =>
        !isTerminal(lifecycle.state) && lifecycle.state !== "quarantined",
    );

    if (waiting.length > 0) {
      this.#blame(
        `an accepted job comes to its end: ${waiting.map(({ lifecycle }) => lifecycle.state).join()}`,
      );
    }

    await Promise.all([
      this.#processes.first.jobs.dispose(),
      this.#processes.second.jobs.dispose(),
    ]);
    await this.#settle();

    if (this.clock.pendingTimers() > 0) {
      this.#blame("nothing wakes the phone after the end");
    }
  };

  get #request() {
    return {
      namespace: this.#name,
      configuration: {
        concurrency: 1,
        capacity: 20,
        installation: null,
        requireBinding: false,
      },
    };
  }

  tasks = (which: Which) => ({
    work: task({
      checkpoint,
      retry: { maxRetries: 1 },
      run: (_input, context) => this.#enter(which, context, null),
    }),
    own: task({
      checkpoint,
      owned: true,
      retry: { maxRetries: 1 },
      run: (_input, context) =>
        this.#enter(which, context, context.owner.generation),
    }),
  });

  #open = (which: Which): Process => {
    const storage = { isOpen: false };

    const jobs = new Shift({
      // Slots are shared inside of one process, and these are two. The storage is asked for the same queue.
      namespace: `${this.#name}-${which}`,
      runtime: { ...this.clock, now: () => this.clock.now() + this.#skew },
      limits: { concurrency: 1, capacity: 20 },
      queue: {
        ...this.#storage.queue,
        open: async () => {
          const session = await this.#storage.queue.open(this.#request);
          const { close } = session;

          storage.isOpen = true;

          session.close = async () => {
            await session.readRevision();
            await close();
            storage.isOpen = false;
          };

          if (which === "second") {
            return session;
          }

          return this.#slow(session);
        },
      },
      tasks: this.tasks(which),
    });

    jobs.status.subscribe(() => this.#hear("status"));
    jobs.diagnostics.events.subscribe(() => this.#hear("diagnostic"));

    return { isDisposed: false, isStarted: false, jobs, storage };
  };

  /** The application is called, and does there what it was told to. */
  #hear = (place: Place) => {
    if (this.#inside?.at !== place) {
      return;
    }

    const { act } = this.#inside;

    this.#inside = null;
    this.labels.add(`inside ${place}`);
    this.#perform(act);
  };

  /** The commit happens, and its answer comes when it is let go. */
  #slow = (session: QueueSession) => {
    const { claim, settle, checkpoint: save, submit, renew } = session;

    const answer = async <TValue>(value: TValue) => {
      await this.#gate?.promise;

      return value;
    };

    session.claim = async (request) => answer(await claim(request));
    session.settle = async (request) => answer(await settle(request));
    session.checkpoint = async (request) => answer(await save(request));
    session.submit = async (request) => answer(await submit(request));
    session.renew = async (request) => answer(await renew(request));

    return session;
  };

  #blame = (law: string) => {
    if (!this.problems.includes(law)) {
      this.problems.push(law);
    }
  };

  #settle = async () => {
    for (let turn = 0; turn < 4; turn += 1) {
      await this.clock.flush();
    }
  };

  #read = async () =>
    (await this.#observer).queryJobs({ order: "oldest", limit: 200 });

  #enter = (
    which: Which,
    context: TaskContext<typeof checkpoint>,
    generation: string | null,
  ) => {
    const { id } = context.job;
    const process = this.#processes[which];

    this.entries.set(id, (this.entries.get(id) ?? 0) + 1);

    if (this.clock.appState() !== "active") {
      this.#blame("nothing starts while the host does not allow it");
    }

    if (process.isDisposed || !process.isStarted) {
      this.#blame("nothing starts after stop() or dispose()");
    }

    if (generation !== null && this.#signedOut.has(generation)) {
      this.#blame("a job of a person who signed out does not start");
    }

    if (this.#returned.has(id)) {
      this.labels.add("done again, because nobody could know");
    }

    for (const other of this.#handlers) {
      if (
        other.job === id &&
        !other.context.signal.aborted &&
        !this.#isLate(other) &&
        other.forwards === this.#forwards
      ) {
        this.#blame("a job has one owner at a time");
      }
    }

    this.#turns.set(id, (this.#turns.get(id) ?? 0) + 1);

    const work = new Promise<"return" | "yield">((resolve, reject) => {
      this.#handlers.push({
        generation,
        epoch: this.#getEpoch(id, generation !== null),
        began: this.clock.monotonic(),
        forwards: this.#forwards,
        job: id,
        which,
        context,
        answer: resolve,
        refuse: reject,
      });
    });

    context.signal.addEventListener("abort", () => this.#hear("abort"));
    this.#hear("handler");

    return work.then((does) => {
      if (does === "yield") {
        return context.yield();
      }

      return undefined;
    });
  };

  /** The jobs of the handlers that nobody has stopped yet. */
  #listWorking = () =>
    this.#handlers.flatMap(({ job, context }) => {
      if (context.signal.aborted) {
        return [];
      }

      return [job];
    });

  #getEpoch = (job: string, isOwned: boolean) =>
    [
      this.#turns.get(job),
      this.#cancelled.has(job),
      isOwned ? this.#changes : 0,
    ].join();

  /** Somebody else decides about its job by now, and everybody could know that. */
  #isLate = (handler: Handler) =>
    handler.epoch !==
      this.#getEpoch(handler.job, handler.generation !== null) ||
    this.clock.monotonic() - handler.began >= LEASE_DURATION;

  #answer = (
    handler: Handler,
    does: "return" | "throw" | "give up" | "yield" | "save",
  ) => {
    if (does === "save") {
      const saves = (handler.context.checkpoint?.saves ?? 0) + 1;
      const wasLate = this.#isLate(handler);

      handler.context.saveCheckpoint({ saves }).then(
        () => {
          this.labels.add("saved");

          if (wasLate) {
            this.#blame("a late one cannot save");
          }
        },
        () => this.labels.add("not saved"),
      );

      return;
    }

    this.#handlers = this.#handlers.filter((other) => other !== handler);

    if (does === "return" && !this.#isLate(handler)) {
      this.#returned.add(handler.job);
    }

    if (does === "throw") {
      handler.refuse(new Error("The server said no."));

      return;
    }

    if (does === "give up") {
      handler.refuse(new PermanentJobError("Never."));

      return;
    }

    handler.answer(does);
  };

  /** Everything here goes on by itself, so that the next act comes in between. */
  #perform = (act: RaceAct) => {
    const watch = (work: Promise<object | void>) => {
      work.catch((error: Error) => {
        if (!(error instanceof ShiftError)) {
          this.#blame(`${act.op} rejected with ${error.message}`);
        }
      });
    };

    if (act.op === "enqueue") {
      const { jobs } = this.#processes[act.via];

      const queued = act.owned
        ? jobs.task("own").enqueue({ owner: jobs.owners.get(this.#ada()) })
        : jobs.task("work").enqueue();

      watch(
        queued.then((answer) => {
          this.labels.add(answer.status);

          if (answer.status === "accepted") {
            this.#accepted.add(answer.job.id);
            answer.job.subscribe(() => this.#hear("job"));
          }
        }),
      );
    } else if (act.op === "start") {
      const process = this.#processes[act.which];

      process.isStarted = !process.isDisposed;
      watch(process.jobs.start());
    } else if (act.op === "stop") {
      this.#processes[act.which].isStarted = false;
      watch(this.#processes[act.which].jobs.stop());
    } else if (act.op === "dispose") {
      const process = this.#processes[act.which];

      process.isDisposed = true;
      watch(
        process.jobs.dispose().then(() => {
          if (process.storage.isOpen) {
            this.#blame("dispose() is over when its storage is closed");
          }
        }),
      );
    } else if (act.op === "open") {
      if (this.#processes[act.which].isDisposed) {
        this.#processes[act.which] = this.#open(act.which);
      }
    } else if (act.op === "active") {
      this.clock.setAppState(act.active ? "active" : "background");
    } else if (act.op === "handler") {
      const handler = this.#handlers.at(act.of === "oldest" ? 0 : -1);

      if (handler !== undefined) {
        this.#answer(handler, act.does);
      }
    } else if (act.op === "cancel") {
      const id = [...this.#known.keys()].at(act.job === "oldest" ? 0 : -1);

      if (id !== undefined) {
        watch(
          this.#processes.second.jobs
            .job(id)
            .cancel()
            .then(({ status }) => {
              if (status === "requested") {
                this.#cancelled.add(id);
              }
            }),
        );
      }
    } else if (act.op === "hold") {
      let open = () => {};

      const promise = new Promise<void>((resolve) => {
        open = resolve;
      });

      this.#gate = this.#gate ?? { promise, open };
    } else if (act.op === "let go") {
      this.#gate?.open();
      this.#gate = null;
    } else if (act.op === "pass") {
      this.#time = act.milliseconds;
    } else if (act.op === "jump") {
      this.#skew += act.milliseconds;
      this.#forwards += act.milliseconds > 0 ? 1 : 0;
      this.#furthest = Math.max(this.#furthest, this.#skew);
    } else if (act.op === "lose") {
      this.#storage.loseNext();
    } else if (act.op === "at once") {
      for (const each of act.acts) {
        this.#perform(each);
      }
    } else if (act.op === "inside") {
      this.#inside = act;
    } else if ("via" in act) {
      this.#changeAda(act.op, act.via, watch);
    }
  };

  #time = 0;

  #ada = () => ({ key: ["ada"], generation: `${this.#generation}` });

  /** A pause of somebody who is paused changes nothing, and the revision says so. */
  #noteChange = (via: Which, generation: string, { revision }: StoredOwner) => {
    if (revision !== (this.#revisions.get(generation) ?? 1)) {
      this.#changes += 1;

      for (const handler of this.#handlers) {
        // docs/ownership.md: a handler in the same instance learns of it through its signal.
        if (handler.generation === generation && handler.which === via) {
          this.#told.add(handler);
        }
      }
    }

    this.#revisions.set(generation, revision);
  };

  #changeAda = (
    op: "sign out" | "sign in" | "pause" | "resume",
    via: Which,
    watch: (work: Promise<object | void>) => void,
  ) => {
    const { owners } = this.#processes[via].jobs;
    const ada = this.#ada();

    if (op === "sign in") {
      watch(
        owners.activate(ada).then((signedIn) => {
          signedIn.subscribe(() => this.#hear("owner"));
        }),
      );

      return;
    }

    const owner = owners.get(ada);

    /** Without an answer nobody can say what happened, and the storage knows. */
    const ask = (change: Promise<StoredOwner>) =>
      change.catch(async (error: Error) => {
        const stored = await (await this.#observer).readOwner(owner.descriptor);

        if (
          !(error instanceof ShiftError) ||
          error.code !== "SUBMISSION_UNKNOWN" ||
          stored === null
        ) {
          throw error;
        }

        return stored;
      });

    if (op !== "sign out") {
      const change = op === "pause" ? owner.pause() : owner.resume();

      watch(
        ask(change).then((next) => this.#noteChange(via, ada.generation, next)),
      );

      return;
    }

    watch(
      ask(owner.revoke()).then((next) => {
        this.#noteChange(via, ada.generation, next);

        // The answer that was lost can be the one to the opening of storage, and then nobody signed out.
        if (next.state !== "revoked") {
          return;
        }

        this.#signedOut.add(ada.generation);
        // Only a sign-out that worked makes room for the next one who signs in.
        this.#generation = this.#signedOut.size + 1;
      }),
    );
  };

  #check = async (after: string) => {
    if (this.#time > 0) {
      const time = this.#time;

      this.#time = 0;
      await this.clock.advance(time);
      await this.#settle();
    }

    if ([...this.#told].some(({ context }) => !context.signal.aborted)) {
      this.#blame("a run that lost its job hears of it");
    }

    const stored = await this.#read();

    for (const job of stored) {
      this.#compare(job);
    }

    const ids = new Set(stored.map(({ id }) => id));

    if ([...this.#accepted].some((id) => !ids.has(id))) {
      this.#blame(`what was accepted is there, after ${after}`);
    }

    const running = stored.filter(({ lifecycle }) => {
      if (lifecycle.state !== "running") {
        return false;
      }

      return lifecycle.lease.expires > this.clock.now() + this.#skew;
    });

    if (this.#skew < this.#furthest) {
      this.labels.add("set back");
    }

    // After the clock was set back, also to where it was, an old lease is good again for a while.
    if (running.length > 1 && !this.labels.has("set back")) {
      this.#blame("limits.concurrency holds over two processes");
    }
  };

  #compare = (job: StoredJob) => {
    const before = this.#known.get(job.id);

    const now = {
      state: job.lifecycle.state,
      revision: job.revision,
      executions: job.counts.execution,
      checkpoint: job.checkpoint.revision,
    };

    this.#known.set(job.id, now);
    this.labels.add(now.state);

    if ((this.entries.get(job.id) ?? 0) > now.executions) {
      this.#blame("every call of a handler is counted");
    }

    if (now.state === "succeeded" && !this.#returned.has(job.id)) {
      this.#blame("a job is done only when its handler said so");
    }

    if (before === undefined) {
      return;
    }

    if (isTerminal(before.state) && before.revision !== now.revision) {
      this.#blame("a job that has ended does not change any more");
    }

    if (
      now.revision < before.revision ||
      now.executions < before.executions ||
      now.checkpoint < before.checkpoint
    ) {
      this.#blame("a revision, a count and a checkpoint never go back");
    }
  };
}
