import type { MockQueueState } from "src/mock/types/MockQueueState";
import type { CandidateCursor } from "src/types/CandidateCursor";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { controlLeaseSchema } from "src/utils/internal/schema/controlLeaseSchema";
import { intentSchema } from "src/utils/internal/schema/intentSchema";
import { jobSchema } from "src/utils/internal/schema/jobSchema";
import { namespaceSchema } from "src/utils/internal/schema/namespaceSchema";
import { ownerSchema } from "src/utils/internal/schema/ownerSchema";
import { receiptSchema } from "src/utils/internal/schema/receiptSchema";
import { slotSchema } from "src/utils/internal/schema/slotSchema";

const tuple = (first: string, second: string) =>
  JSON.stringify([first, second]);

const compareCandidate = (
  first: CandidateCursor,
  second: CandidateCursor,
  order: "priority" | "oldest",
) => {
  if (order === "oldest") {
    return first.sequence - second.sequence;
  }

  if (first.priority !== second.priority) {
    return second.priority - first.priority;
  }

  if (first.eligible !== second.eligible) {
    return first.eligible - second.eligible;
  }

  return first.sequence - second.sequence;
};

// A record is checked once, when the protocol writes it. A read hands back the
// record this process stored, which is already a frozen, validated copy.
export const createMockTransaction = (
  state: MockQueueState,
): QueueTransaction => ({
  namespace: {
    read: async () => state.namespace,
    write: async (value) => {
      state.namespace = namespaceSchema.parse(value);
    },
  },
  jobs: {
    read: async (id) => state.jobs.get(id) ?? null,
    write: async (job) => {
      state.jobs.set(job.id, jobSchema.parse(job));
    },
    query: async (query) =>
      [...state.jobs.values()]
        .flatMap((job) => {
          if (query.task !== undefined && job.task.id !== query.task) {
            return [];
          }

          if (
            query.owner !== undefined &&
            (job.owner?.key !== query.owner.key ||
              job.owner.generation !== query.owner.generation)
          ) {
            return [];
          }

          if (
            query.states !== undefined &&
            !query.states.includes(job.lifecycle.state)
          ) {
            return [];
          }

          if (
            query.after !== undefined &&
            (query.order === "oldest"
              ? job.sequence <= query.after
              : job.sequence >= query.after)
          ) {
            return [];
          }

          if (
            query.payload !== undefined &&
            job.payload.status !== query.payload
          ) {
            return [];
          }

          if (
            query.settled !== undefined &&
            (job.timestamps.settled === null ||
              job.timestamps.settled > query.settled.before)
          ) {
            return [];
          }

          return [job];
        })
        .sort((first, second) => {
          if (query.order === "oldest") {
            return first.sequence - second.sequence;
          }

          return second.sequence - first.sequence;
        })
        .slice(0, query.limit),
    candidates: async (query) => {
      const selected = [...state.jobs.values()]
        .flatMap((job) => {
          if (
            job.lifecycle.state !== "queued" &&
            job.lifecycle.state !== "blocked"
          ) {
            return [];
          }

          if (job.timestamps.eligible > query.at) {
            return [];
          }

          const cursor = {
            sequence: job.sequence,
            eligible: job.timestamps.eligible,
            priority: job.policy.priority,
          };

          if (
            query.after !== null &&
            compareCandidate(cursor, query.after, query.order) <= 0
          ) {
            return [];
          }

          return [{ job, cursor }];
        })
        .sort((first, second) =>
          compareCandidate(first.cursor, second.cursor, query.order),
        )
        .slice(0, query.limit)
        .map(({ job }) => job);

      const last = selected.at(-1);

      const next =
        last === undefined || selected.length < query.limit
          ? null
          : {
              sequence: last.sequence,
              priority: last.policy.priority,
              eligible: last.timestamps.eligible,
            };

      return { jobs: selected, next, unreadable: 0, order: query.order };
    },
    countLeases: async (at) =>
      [...state.jobs.values()].filter(
        (job) =>
          job.lifecycle.state === "running" && job.lifecycle.lease.expires > at,
      ).length,
    countPending: async () =>
      [...state.jobs.values()].filter((job) => !isTerminal(job.lifecycle.state))
        .length,
  },
  owners: {
    read: async (owner) =>
      state.owners.get(tuple(owner.key, owner.generation)) ?? null,
    current: async (key) =>
      [...state.owners.values()].find(
        (owner) => owner.descriptor.key === key && owner.state !== "revoked",
      ) ?? null,
    write: async (owner) => {
      state.owners.set(
        tuple(owner.descriptor.key, owner.descriptor.generation),
        ownerSchema.parse(owner),
      );
    },
  },
  receipts: {
    read: async (scope, request) =>
      state.receipts.get(tuple(scope, request)) ?? null,
    write: async (receipt) => {
      state.receipts.set(
        tuple(receipt.scope, receipt.request.id),
        receiptSchema.parse(receipt),
      );
    },
  },
  slots: {
    read: async (scope, key) => state.slots.get(tuple(scope, key)) ?? null,
    write: async (slot) => {
      state.slots.set(tuple(slot.scope, slot.key), slotSchema.parse(slot));
    },
    remove: async (scope, key) => {
      state.slots.delete(tuple(scope, key));
    },
  },
  scheduler: {
    read: async () => state.scheduler,
    write: async (intent) => {
      state.scheduler = intentSchema.parse(intent);
    },
  },
  control: {
    read: async () => state.control,
    write: async (lease) => {
      state.control = controlLeaseSchema.parse(lease);
    },
  },
});
