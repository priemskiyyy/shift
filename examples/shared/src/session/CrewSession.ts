import type { OwnerHandle } from "@priemskiyyy/shift";
import { z } from "zod";
import { crewSchema } from "../schemas/crewSchema";
import type { Crew } from "../schemas/crewSchema";

const descriptorSchema = z.object({
  crew: crewSchema,
  generation: z.string().min(1).max(1024),
});

const journalSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("active"), session: descriptorSchema }),
  z.object({
    status: z.literal("switching"),
    previous: descriptorSchema.nullable(),
    next: descriptorSchema,
  }),
]);

type Descriptor = z.output<typeof descriptorSchema>;
type Journal = z.output<typeof journalSchema>;

export type CrewSessionValue = Descriptor & { owner: OwnerHandle };

type CrewSessionOptions = {
  owners: {
    get: (options: {
      key: Array<string | number | boolean | null>;
      generation: string;
    }) => OwnerHandle;
    activate: (options: {
      key: Array<string | number | boolean | null>;
      generation: string;
    }) => Promise<OwnerHandle>;
  };
  storage: {
    getItemAsync: (key: string) => Promise<string | null>;
    setItemAsync: (key: string, value: string) => Promise<void>;
  };
  randomUUID: () => string;
};

/** One foreground coordinator owns the session journal, so a crash between revoking and activating recovers on restart. It stores no credentials. */
export class CrewSession {
  #options: CrewSessionOptions;

  #tail: Promise<void> = Promise.resolve();

  constructor(options: CrewSessionOptions) {
    this.#options = options;
  }

  #run = <TValue>(operation: () => Promise<TValue>): Promise<TValue> => {
    const next = this.#tail.then(operation, operation);

    this.#tail = next.then(
      () => {},
      () => {},
    );

    return next;
  };

  #write = (journal: Journal) =>
    this.#options.storage.setItemAsync("session-v1", JSON.stringify(journal));

  #finish = async (journal: Journal): Promise<CrewSessionValue> => {
    if (journal.status === "switching" && journal.previous !== null) {
      await this.#options.owners
        .get({
          key: ["crew", journal.previous.crew],
          generation: journal.previous.generation,
        })
        .revoke();
    }

    const descriptor =
      journal.status === "active" ? journal.session : journal.next;

    const owner = await this.#options.owners.activate({
      key: ["crew", descriptor.crew],
      generation: descriptor.generation,
    });

    if (journal.status === "switching") {
      await this.#write({ status: "active", session: descriptor });
    }

    return { ...descriptor, owner };
  };

  #restore = async () => {
    const stored = await this.#options.storage.getItemAsync("session-v1");

    if (stored === null) {
      return null;
    }

    return this.#finish(journalSchema.parse(JSON.parse(stored)));
  };

  restore = () => this.#run(this.#restore);

  activate = (crew: Crew) =>
    this.#run(async () => {
      const current = await this.#restore();

      if (current?.crew === crew) {
        return current;
      }

      const journal: Journal = {
        status: "switching",
        previous:
          current === null
            ? null
            : { crew: current.crew, generation: current.generation },
        next: descriptorSchema.parse({
          crew,
          generation: this.#options.randomUUID(),
        }),
      };

      // Record both generations before crossing the separate queue commit boundary.
      await this.#write(journal);

      return this.#finish(journal);
    });
}
