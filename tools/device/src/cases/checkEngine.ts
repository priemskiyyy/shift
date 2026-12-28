import type { QueueAdapter } from "@priemskiyyy/shift/adapter";
import { Shift } from "@priemskiyyy/shift";
import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";
import { runtime } from "src/shift/runtime";
import { tasks } from "src/shift/tasks";

type CheckEngineOptions = {
  queue: () => QueueAdapter;
  journal: string;
  synchronous: number;
  /** Reads the journal mode of the same file over a connection that Shift does not own. */
  readJournal: () => Promise<string>;
};

/** Opens a queue on this device's SQLite, runs a job, reopens the file and reads everything back. */
export const checkEngine = async (
  options: CheckEngineOptions,
): Promise<Check[]> => {
  const { queue, journal, synchronous, readJournal } = options;
  const namespace = "engine-v1";
  const first = new Shift({ namespace, runtime, queue: queue(), tasks });

  await first.ready();

  const facts = first.storage.facts;

  record("storage-facts", { kind: first.storage.kind, facts });

  const answer = await first.task("note").enqueue({ label: "engine" });

  if (answer.status !== "accepted") {
    return [{ claim: "accepts a job", pass: false, seen: answer.status }];
  }

  await first.start();

  const settled = await answer.job.wait({ timeout: { seconds: 20 } });
  const state = settled.status === "ready" ? settled.value.state : null;
  const outside = await readJournal();

  await first.dispose();

  const second = new Shift({ namespace, runtime, queue: queue(), tasks });
  const kept = await second.job(answer.job.id).read();

  await second.dispose();

  const keptState = kept.status === "ready" ? kept.value.state : kept.status;

  return [
    {
      claim: `selects the ${journal} journal`,
      pass: facts?.["journal"] === journal,
      seen: `${facts?.["journal"]}`,
    },
    {
      claim: `another connection reads the ${journal} journal`,
      pass: outside === journal,
      seen: outside,
    },
    {
      claim: `keeps synchronous at ${synchronous}`,
      pass: facts?.["synchronous"] === synchronous,
      seen: `${facts?.["synchronous"]}`,
    },
    {
      claim: "names the SQLite it loaded",
      pass: typeof facts?.["version"] === "string",
      seen: `${facts?.["version"]}`,
    },
    { claim: "runs a job", pass: state === "succeeded", seen: state },
    {
      claim: "finds the finished job after the file is reopened",
      pass: keptState === "succeeded",
      seen: keptState,
    },
  ];
};
