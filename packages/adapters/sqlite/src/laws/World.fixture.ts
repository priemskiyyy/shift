import {
  PermanentJobError,
  RetryableJobError,
  Shift,
  task,
} from "@priemskiyyy/shift";
import { isTerminal, ShiftError } from "@priemskiyyy/shift/adapter";
import { createMockRuntime } from "@priemskiyyy/shift/mock";
import { z } from "zod";

import type {
  EnqueueResult,
  QueueAdapter,
  RetryPolicy,
  ShiftRuntime,
  TaskContext,
  TaskDefinition,
} from "@priemskiyyy/shift";
import type {
  LeaseToken,
  QueueSession,
  StoredJob,
} from "@priemskiyyy/shift/adapter";
import type { Act, Order, Person, Step } from "src/laws/Act.fixture";
import {
  CAPACITY,
  LEASE,
  RETRY,
  RETRY_AFTER,
  START,
} from "src/laws/constants.fixture";
import { JobTable } from "src/laws/JobTable.fixture";

const STEPS = [
  "succeed",
  "fail",
  "fail-for-good",
  "fail-until-later",
  "yield",
  "save-and-yield",
  "defer",
] satisfies Step[];

const input = z.object({ steps: z.array(z.enum(STEPS)) });
const checkpoint = z.object({ saves: z.number() });

const CONFIGURATION = {
  concurrency: 1,
  capacity: CAPACITY,
  installation: null,
  requireBinding: false,
};

type Trouble = "none" | "unheard" | "refused";

type Told = { said: string; law: string };

let worlds = 0;

const sortNumbers = (numbers: number[]) =>
  [...numbers].sort((left, right) => left - right);

const describeStored = (job: StoredJob) => {
  const { lifecycle } = job;
  const isOver = isTerminal(lifecycle.state);
  let reason: string | null = null;

  if ("reason" in lifecycle) {
    reason = lifecycle.reason;
  }

  if ("error" in lifecycle) {
    reason = lifecycle.error.code;
  }

  const saved =
    job.payload.status === "retained" && job.payload.checkpoint.kind === "json"
      ? checkpoint.parse(job.payload.checkpoint.value).saves
      : 0;

  return {
    state: lifecycle.state,
    reason,
    eligible: isOver ? null : job.timestamps.eligible,
    settled: job.timestamps.settled,
    executions: job.counts.execution,
    failures: job.counts.failure,
    interruptions: job.counts.interruption,
    yields: job.counts.yield,
    stalls: isOver ? null : job.counts.noProgress,
    outcome: job.effect.outcome,
    checkpoint: saved,
    owner:
      job.owner === null
        ? null
        : `${decodeURIComponent(job.owner.key).slice(5, -2)} ${job.owner.generation}`,
  };
};

/** An application over one storage, and the table that says what has to be there after each act. */
export class World {
  problems: Told[] = [];

  table = new JobTable();

  /** What each act came to, for the states that a story has to reach. */
  reached = new Set<string>();

  #queue: QueueAdapter;

  #namespace: string;

  #clock = createMockRuntime({ now: START });

  #skew = 0;

  #trouble: Trouble = "none";

  #ran: string[] = [];

  #executions = new Map<string, number>();

  #jobs: ReturnType<World["open"]>;

  /** Looks at the storage from outside, and is the other process too. */
  #other: Promise<QueueSession>;

  #dead: { lease: LeaseToken; turn: number } | null = null;

  constructor(queue: QueueAdapter) {
    worlds += 1;
    this.#queue = queue;
    this.#namespace = `laws-${worlds}`;
    this.#jobs = this.open();
    this.#other = queue.open({
      namespace: this.#namespace,
      configuration: CONFIGURATION,
    });
  }

  /** What a start of the application does. */
  open = () => {
    const runtime: ShiftRuntime = {
      ...this.#clock,
      now: () => this.#clock.now() + this.#skew,
    };

    const definition = {
      input,
      checkpoint,
      retry: {
        maxRetries: this.table.maxRetries,
        backoff: {
          initial: { milliseconds: RETRY.initial },
          max: { milliseconds: RETRY.max },
          jitter: "none",
        },
      },
    } satisfies {
      input: typeof input;
      checkpoint: typeof checkpoint;
      retry: RetryPolicy;
    };

    return new Shift({
      namespace: this.#namespace,
      runtime,
      limits: { concurrency: CONFIGURATION.concurrency, capacity: CAPACITY },
      queue: { ...this.#queue, open: this.#openTroubled },
      tasks: {
        work: task({
          ...definition,
          run: (value, context) => this.#handle(value.steps, context),
        }),
        own: task({
          ...definition,
          owned: true,
          run: (value, context) => {
            const [person] = z.tuple([z.string()]).parse(context.owner.key);

            if (
              context.owner.generation !==
              this.#generation(z.enum(["ada", "bob"]).parse(person))
            ) {
              this.#blame(
                "a job of a person who signed out never runs",
                `${person} ${context.owner.generation} ran`,
              );
            }

            return this.#handle(value.steps, context);
          },
        }),
      },
    });
  };

  play = async (acts: Act[]) => {
    for (const act of acts) {
      await this.#step(act);
      await this.#compare(JSON.stringify(act));

      if (this.problems.length > 0) {
        break;
      }
    }
  };

  close = async () => {
    await this.#jobs.dispose();
    await (await this.#other).close();
  };

  #generation = (person: Person) => `${this.table.generation(person)}`;

  #blame = (law: string, said: string) => {
    this.problems.push({ law, said });
  };

  #openTroubled: QueueAdapter["open"] = async (request) => {
    const session = await this.#queue.open(request);
    const { submit, readSubmission } = session;

    session.submit = async (submission) => {
      if (this.#trouble === "refused") {
        throw new ShiftError({
          code: "QUEUE_IO",
          message: "The disk is full.",
        });
      }

      const answer = await submit(submission);

      if (this.#trouble === "unheard") {
        throw new ShiftError({ code: "SUBMISSION_UNKNOWN", message: "Lost." });
      }

      return answer;
    };

    session.readSubmission = async (scope, id) => {
      if (this.#trouble === "unheard") {
        throw new ShiftError({ code: "QUEUE_IO", message: "Gone." });
      }

      return readSubmission(scope, id);
    };

    return session;
  };

  #count = (id: string) => {
    const execution = (this.#executions.get(id) ?? 0) + 1;

    this.#executions.set(id, execution);

    return execution;
  };

  #handle = async (steps: Step[], context: TaskContext<typeof checkpoint>) => {
    const { id } = context.job;
    const step = steps[this.#count(id) - 1] ?? "succeed";

    this.#ran.push(id);

    if (this.#clock.appState() !== "active") {
      this.#blame("nothing runs while the host does not allow it", id);
    }

    if (step === "succeed") {
      return undefined;
    }

    if (step === "fail") {
      throw new Error("The server said no.");
    }

    if (step === "fail-for-good") {
      throw new PermanentJobError("Never.");
    }

    if (step === "fail-until-later") {
      throw new RetryableJobError("Later.", { milliseconds: RETRY_AFTER });
    }

    if (step === "defer") {
      return context.defer({ reason: "laws" });
    }

    if (step === "save-and-yield") {
      await context.saveCheckpoint({
        saves: (context.checkpoint?.saves ?? 0) + 1,
      });
    }

    return context.yield();
  };

  /** Every job as it is stored, in the order in which it was accepted. */
  #read = async () =>
    (await this.#other).queryJobs({ order: "oldest", limit: 200 });

  #compare = async (after: string) => {
    const stored = (await this.#read()).map(describeStored);
    const expected = this.table.describe();

    expected.forEach((row) => this.reached.add(`${row.state} ${row.reason}`));

    if (stored.length < expected.length) {
      this.#blame("what was accepted is there", after);
    }

    for (let index = 0; index < stored.length; index += 1) {
      const says = JSON.stringify(stored[index]);
      const should = JSON.stringify(expected[index]);

      if (says !== should) {
        this.#blame(
          "the storage says the same as a table of jobs",
          `after ${after}, job ${index}:\nstored ${says}\ntable  ${should}`,
        );
      }
    }
  };

  /** `rejected` means that nothing was stored, and `unknown` that nobody knows. */
  #enqueue = async (order: Order, trouble: Trouble) => {
    this.#trouble = trouble;

    const expires =
      order.expires === null
        ? {}
        : { expires: { at: this.table.now + order.expires } };

    const options = (request: { id: string } | null) => ({
      ...(request === null ? {} : { request }),
      priority: order.priority,
      timing: { delay: { milliseconds: order.delay }, ...expires },
      ...(order.dedupe === null
        ? {}
        : { dedupe: { key: ["law"], mode: order.dedupe } }),
    });

    const send = async (
      request: { id: string } | null,
    ): Promise<EnqueueResult<TaskDefinition>> => {
      const value = { steps: order.steps };

      if (order.person === null) {
        return this.#jobs.task("work").enqueue(value, options(request));
      }

      const owner = this.#jobs.owners.get(this.#describePerson(order.person));

      return this.#jobs.task("own").enqueue(value, {
        ...options(request),
        owner,
      });
    };

    const answer = await send(
      order.request === null ? null : { id: order.request },
    );

    this.#trouble = "none";

    if (trouble === "refused") {
      if (answer.status !== "rejected") {
        this.#blame("a full disk is told", answer.status);
      }

      return;
    }

    const said = JSON.stringify([order, expires]);
    const should = this.table.enqueue(order, said);

    if (should.status === "rejected") {
      this.reached.add(should.code);

      if (answer.status !== "rejected" || answer.error.code !== should.code) {
        this.#blame(
          `an enqueue that has to be ${should.code} is`,
          JSON.stringify(answer),
        );
      }

      return;
    }

    const id = (await this.#read())[should.job]?.id;

    if (trouble === "none") {
      if (answer.status !== "accepted" || answer.job.id !== id) {
        this.#blame("an accepted job is the stored one", answer.status);
      }

      return;
    }

    if (answer.status !== "unknown") {
      this.#blame("`unknown` is told when nobody knows", answer.status);

      return;
    }

    const again = await send(answer.request);

    if (again.status !== "accepted" || again.job.id !== id) {
      this.#blame(
        "the same request finds what was stored after `unknown`",
        again.status,
      );
    }

    // From now on the id that Shift made up is known, too. No story uses it again.
  };

  #describePerson = (person: Person) => ({
    key: [person],
    generation: this.#generation(person),
  });

  #run = async () => {
    this.#ran = [];
    await this.#jobs.run();

    const { ran, reached } = this.table.run();
    const stored = await this.#read();
    const ids = stored.map(({ id }) => id);
    const numbers = this.#ran.map((id) => ids.indexOf(id));

    for (const job of reached) {
      const state = stored[job]?.lifecycle.state;

      if (state === "expired" || state === "cancelled") {
        this.table.look(job);
      }
    }

    if (sortNumbers(numbers).join() !== sortNumbers(ran).join()) {
      this.#blame(
        "a pass runs every job that may run, once, and no other",
        `ran ${numbers.join()}, and may run ${ran.join()}`,
      );
    }
  };

  #die = async (index: number, saves: boolean) => {
    const session = await this.#other;
    const job = (await this.#read())[index];
    const turn = this.table.die(index, saves);

    if (job === undefined) {
      return;
    }

    const at = this.table.now;

    const claimed = await session.claim({
      job,
      task: job.task,
      runner: { id: "dead" },
      execution: { id: `dead-${this.#count(job.id)}-${job.revision}` },
      at,
      duration: LEASE,
      order: "oldest",
    });

    if ((claimed.status === "applied") !== (turn !== null)) {
      this.#blame("a job has one owner at a time", claimed.status);
    }

    if (claimed.status !== "applied" || turn === null) {
      this.#executions.set(job.id, (this.#executions.get(job.id) ?? 1) - 1);

      return;
    }

    const { lease } = claimed.job.lifecycle;

    await session.authorizeInvocation({ lease, at });
    this.#dead = { lease, turn };
    this.reached.add("died");

    if (saves) {
      const before = describeStored(job).checkpoint;

      await session.checkpoint({
        lease,
        at,
        revision: job.checkpoint.revision,
        checkpoint: { kind: "json", value: { saves: before + 1 } },
      });
    }
  };

  #giveBack = async () => {
    if (this.#dead === null) {
      return;
    }

    const { lease, turn } = this.#dead;

    const answer = await (
      await this.#other
    ).settle({
      lease,
      at: this.table.now,
      outcome: { status: "interrupted", stalled: false },
    });

    const could = this.table.giveBack(turn);

    if (could && lease.expires <= this.table.now) {
      this.reached.add("gave back late");
    }

    if ((answer.status === "applied") !== could) {
      this.#blame("a process that slept gives its job back", answer.status);
    }
  };

  #wake = async () => {
    if (this.#dead === null) {
      return;
    }

    const { lease, turn } = this.#dead;
    const session = await this.#other;
    const at = this.table.now;

    const answer = await session.settle({
      lease,
      at,
      outcome: { status: "succeeded", output: { kind: "absent" } },
    });

    const could = this.table.wake(turn);

    this.reached.add(could ? "woke in time" : "woke too late");

    if ((answer.status === "applied") !== could) {
      this.#blame("a late one cannot save", answer.status);
    }
  };

  #change = async (
    person: Person,
    act: "activate" | "pause" | "resume" | "revoke",
  ) => {
    const { owners } = this.#jobs;
    const described = this.#describePerson(person);
    const code = this.table.change(person, act);

    const work =
      act === "activate"
        ? owners.activate(described)
        : owners.get(described)[act]();

    const said = await work.then(
      () => null,
      (error: ShiftError) => error.code,
    );

    if (said !== code) {
      this.#blame(`${act} answers ${code}`, `${said}`);
    }
  };

  #step = async (act: Act) => {
    if (act.act === "enqueue") {
      return this.#enqueue(act.order, "none");
    }

    if (act.act === "enqueue-unheard") {
      return this.#enqueue(act.order, "unheard");
    }

    if (act.act === "enqueue-refused") {
      return this.#enqueue(act.order, "refused");
    }

    if (act.act === "run") {
      return this.#run();
    }

    if (act.act === "run-in-background") {
      this.#clock.setAppState("background");
      await this.#jobs.run();
      this.#clock.setAppState("active");

      return undefined;
    }

    if (act.act === "pass") {
      await this.#clock.advance(act.milliseconds);
      this.table.now += act.milliseconds;

      return undefined;
    }

    if (act.act === "jump") {
      this.#skew += act.milliseconds;
      this.table.now += act.milliseconds;

      return undefined;
    }

    if (act.act === "cancel") {
      const job = (await this.#read())[act.job];

      if (job === undefined) {
        return undefined;
      }

      const { status } = await this.#jobs.job(job.id).cancel();
      const should = this.table.cancel(act.job);

      if (status !== should) {
        this.#blame(`cancel answers ${should}`, status);
      }

      return undefined;
    }

    if (act.act === "restart" || act.act === "update") {
      if (act.act === "update") {
        this.table.maxRetries = act.maxRetries;
      }

      await this.#jobs.dispose();
      this.#jobs = this.open();

      return undefined;
    }

    if (act.act === "die") {
      return this.#die(act.job, act.saves);
    }

    if (act.act === "wake") {
      return this.#wake();
    }

    if (act.act === "give-back") {
      return this.#giveBack();
    }

    return this.#change(act.person, act.act);
  };
}
