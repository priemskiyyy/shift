import { expectTypeOf } from "vitest";

import type { BackgroundReport } from "src/types/BackgroundReport";
import type { CandidatePage } from "src/types/CandidatePage";
import type { ClaimRequest } from "src/types/ClaimRequest";
import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { EnqueueResult } from "src/types/EnqueueResult";
import type { ExecutionOpportunity } from "src/types/ExecutionOpportunity";
import type { InvocationResult } from "src/types/internal/InvocationResult";
import type { JobBlocker } from "src/types/JobBlocker";
import type { JobExplanation } from "src/types/JobExplanation";
import type { JobPolicy } from "src/types/JobPolicy";
import type { JobState } from "src/types/JobState";
import type { JobView } from "src/types/JobView";
import type { MutationResult } from "src/types/MutationResult";
import type { Observed } from "src/types/Observed";
import type { QueueCapabilities } from "src/types/QueueCapabilities";
import type { SchedulerObservation } from "src/types/SchedulerObservation";
import type { Settlement } from "src/types/Settlement";
import type { ShiftErrorCode } from "src/types/ShiftErrorCode";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { StorageStatus } from "src/types/StorageStatus";
import type { StoredError } from "src/types/StoredError";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredOwner } from "src/types/StoredOwner";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { ShiftError } from "src/utils/ShiftError";
import type { QueueSession } from "src/utils/QueueSession";
import type { JobHandle } from "src/utils/internal/handles/JobHandle";

// Every closed union is pinned here, so adding a member fails this file first.
// The compiler then lists the consumers that map it; also review the ones it
// cannot see: the SQLite CHECK lists, the documentation tables and the
// `!== "active"`-style comparisons.

type Variant<TUnion, TTag extends string, TValue extends string> = Extract<
  TUnion,
  Record<TTag, TValue>
>;

type Refusal<TStatus extends "stale" | "blocked"> = Variant<
  MutationResult,
  "status",
  TStatus
>["reason"];

// The lifecycle: a state and exactly the fields valid in it.
type Lifecycle<TState extends JobState> = Variant<
  StoredJob["lifecycle"],
  "state",
  TState
>;

expectTypeOf<JobState>().toEqualTypeOf<
  | "queued"
  | "blocked"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired"
  | "quarantined"
>();

expectTypeOf<keyof Lifecycle<"queued">>().toEqualTypeOf<"state" | "reason">();
expectTypeOf<Lifecycle<"queued">["reason"]>().toEqualTypeOf<
  "new" | "retry" | "continuation" | "interruption-recovery"
>();
expectTypeOf<keyof Lifecycle<"blocked">>().toEqualTypeOf<"state" | "reason">();
expectTypeOf<keyof Lifecycle<"running">>().toEqualTypeOf<
  "state" | "phase" | "lease" | "cancellation"
>();
expectTypeOf<Lifecycle<"running">["phase"]>().toEqualTypeOf<
  "preparing" | "executing"
>();
expectTypeOf<keyof Lifecycle<"succeeded">>().toEqualTypeOf<
  "state" | "output"
>();
expectTypeOf<keyof Lifecycle<"failed">>().toEqualTypeOf<"state" | "error">();
expectTypeOf<keyof Lifecycle<"cancelled">>().toEqualTypeOf<
  "state" | "reason"
>();
expectTypeOf<keyof Lifecycle<"expired">>().toEqualTypeOf<"state">();
expectTypeOf<keyof Lifecycle<"quarantined">>().toEqualTypeOf<
  "state" | "error"
>();

// The stored facts a lifecycle sits beside.
expectTypeOf<StoredJob["payload"]["status"]>().toEqualTypeOf<
  "retained" | "pruned"
>();
expectTypeOf<StoredJob["effect"]["outcome"]>().toEqualTypeOf<
  "not-started" | "reported-complete" | "unknown"
>();
expectTypeOf<StoredOwner["state"]>().toEqualTypeOf<
  "active" | "paused" | "revoked"
>();
expectTypeOf<StoredError["category"]>().toEqualTypeOf<
  "application" | "contract" | "interruption"
>();
expectTypeOf<StoredError["code"]>().toEqualTypeOf<
  | "TASK_FAILED"
  | "TASK_TIMEOUT"
  | "INVALID_INPUT"
  | "INVALID_OUTPUT"
  | "INVALID_CHECKPOINT"
  | "MIGRATION_FAILED"
  | "NO_PROGRESS"
  | "OWNER_REQUIRED"
>();
expectTypeOf<JobPolicy["constraints"]["network"]>().toEqualTypeOf<
  "online" | "unmetered" | null
>();
expectTypeOf<JobPolicy["retry"]["backoff"]["jitter"]>().toEqualTypeOf<
  "none" | "full"
>();
expectTypeOf<NonNullable<StoredJob["dedupe"]>["mode"]>().toEqualTypeOf<
  "join-pending" | "join-active"
>();

// The public job view: which payload exists, and why a payload is unusable.
expectTypeOf<JobView["payload"]>().toEqualTypeOf<
  "available" | "pruned" | "incompatible"
>();
expectTypeOf<
  Variant<JobView, "payload", "incompatible">["reason"]
>().toEqualTypeOf<"task-unavailable" | "version" | "schema">();

expectTypeOf<JobBlocker>().toEqualTypeOf<
  | {
      kind: "task";
      reason: "unavailable" | "future-version" | "migration-required";
    }
  | { kind: "owner"; reason: "missing" | "paused" | "revoked" }
  | { kind: "installation"; reason: "unverified" }
  | {
      kind: "lifecycle";
      reason: "terminal" | "quarantined" | "leased" | "recovery-required";
    }
  | { kind: "timing"; reason: "delayed" | "expired" }
  | { kind: "capacity"; scope: "namespace" | "physical" }
  | { kind: "foreground"; reason: "inactive" | "stopped" }
  | {
      kind: "network";
      required: "online" | "unmetered";
      verification: "preflight-required";
    }
  | {
      kind: "scheduler";
      reason:
        "disabled" | "registration-missing" | "unobserved" | "unavailable";
    }
>();

expectTypeOf<Observed<number>>().toEqualTypeOf<
  | { status: "uninitialized" }
  | { status: "loading" }
  | { status: "ready"; value: number }
  | { status: "missing" }
  | { status: "error"; error: ShiftError; previous: number | null }
  | { status: "disposed"; previous: number | null }
>();

expectTypeOf<StorageStatus>().toEqualTypeOf<
  | { status: "uninitialized" }
  | { status: "opening" }
  | { status: "ready" }
  | { status: "error"; error: ShiftError }
  | { status: "disposed" }
>();

expectTypeOf<BackgroundReport["status"]>().toEqualTypeOf<
  "unconfigured" | "uninitialized" | "ready" | "disposed"
>();
expectTypeOf<
  keyof Variant<BackgroundReport, "status", "ready">
>().toEqualTypeOf<"status" | "desired" | "observed">();

expectTypeOf<JobExplanation["status"]>().toEqualTypeOf<"missing" | "ready">();
expectTypeOf<keyof Variant<JobExplanation, "status", "ready">>().toEqualTypeOf<
  | "status"
  | "job"
  | "observed"
  | "eligibility"
  | "blockers"
  | "effect"
  | "execution"
  | "scheduling"
  | "storage"
  | "caveats"
>();

expectTypeOf<EnqueueResult<TaskDefinition>["status"]>().toEqualTypeOf<
  "accepted" | "rejected" | "unknown"
>();
expectTypeOf<
  Awaited<ReturnType<JobHandle<TaskDefinition>["cancel"]>>["status"]
>().toEqualTypeOf<
  | "requested"
  | "cancelled-before-start"
  | "cancelled-after-invocation"
  | "already-settled"
  | "missing"
>();

// Queue protocol: how an execution ended, and why a command was refused.
expectTypeOf<Settlement["status"]>().toEqualTypeOf<
  | "succeeded"
  | "failed"
  | "yielded"
  | "deferred"
  | "interrupted"
  | "quarantined"
>();
expectTypeOf<keyof Variant<Settlement, "status", "succeeded">>().toEqualTypeOf<
  "status" | "output"
>();
expectTypeOf<keyof Variant<Settlement, "status", "failed">>().toEqualTypeOf<
  "status" | "error" | "retry"
>();
expectTypeOf<keyof Variant<Settlement, "status", "yielded">>().toEqualTypeOf<
  "status" | "delay"
>();
expectTypeOf<keyof Variant<Settlement, "status", "deferred">>().toEqualTypeOf<
  "status" | "reason" | "until"
>();
expectTypeOf<
  keyof Variant<Settlement, "status", "interrupted">
>().toEqualTypeOf<"status" | "stalled">();
expectTypeOf<
  keyof Variant<Settlement, "status", "quarantined">
>().toEqualTypeOf<"status" | "error">();

expectTypeOf<MutationResult["status"]>().toEqualTypeOf<
  "applied" | "stale" | "blocked"
>();
expectTypeOf<Refusal<"stale">>().toEqualTypeOf<
  | "missing"
  | "revision"
  | "identity"
  | "settled"
  | "replaced"
  | "expired"
  | "payload"
  | "cancelled"
  | "owner-inactive"
  | "owner-changed"
  | "scheduling-disabled"
  | "persistence"
>();
expectTypeOf<Refusal<"blocked">>().toEqualTypeOf<
  | "compatibility"
  | "state"
  | "payload"
  | "delayed"
  | "expired"
  | "fairness-refresh"
  | "scheduling-disabled"
  | "installation-unverified"
  | "owner-revoked"
  | "owner-inactive"
  | "namespace-concurrency"
>();
expectTypeOf<InvocationResult["status"]>().toEqualTypeOf<
  "returned" | "continued" | "failed" | "invalid-output"
>();

expectTypeOf<
  Parameters<QueueSession["changeOwner"]>[0]["action"]
>().toEqualTypeOf<"activate" | "pause" | "resume" | "revoke">();
expectTypeOf<NonNullable<ClaimRequest["order"]>>().toEqualTypeOf<
  CandidatePage["order"]
>();
expectTypeOf<CandidatePage["order"]>().toEqualTypeOf<"priority" | "oldest">();

// Evidence and host: what adapters report and what the runtime provides.
expectTypeOf<SchedulerObservation["availability"]>().toEqualTypeOf<
  "available" | "restricted" | "unavailable" | "unknown"
>();
expectTypeOf<SchedulerObservation["registered"]>().toEqualTypeOf<
  boolean | "unknown"
>();
expectTypeOf<SchedulerObservation["expiration"]>().toEqualTypeOf<
  "native" | "soft-only"
>();
expectTypeOf<ReturnType<ShiftRuntime["appState"]>>().toEqualTypeOf<
  "active" | "inactive" | "background" | "unknown"
>();
expectTypeOf<ExecutionOpportunity["source"]>().toEqualTypeOf<
  "foreground" | "native"
>();
expectTypeOf<QueueCapabilities>().toEqualTypeOf<{
  persistence: "durable" | "ephemeral";
  coordination: "process" | "database";
  changeHints: "local" | "external" | "none";
}>();

expectTypeOf<DiagnosticCode>().toEqualTypeOf<
  | "INVALID_CHECKPOINT"
  | "COMPLETION_UNCONFIRMED"
  | "CONDITION_UNAVAILABLE"
  | "PROGRESS_UNCONFIRMED"
  | "UNREADABLE_QUEUE_ROW"
  | "PHYSICAL_EXECUTION_UNRESOLVED"
  | "NATIVE_RECONCILIATION_FAILED"
  | "FOREGROUND_FAILED"
  | "EXECUTION_UNCONFIRMED"
  | "NATIVE_SERVICE_FAILED"
  | "NATIVE_EVENT_FAILED"
  | "NATIVE_EXPIRATION_UNAVAILABLE"
  | "RETENTION_FAILED"
>();

expectTypeOf<ShiftErrorCode>().toEqualTypeOf<
  | "INVALID_CONFIGURATION"
  | "VALIDATION"
  | "DISPOSED"
  | "QUEUE_IO"
  | "SUBMISSION_UNKNOWN"
  | "SUBMISSION_CONFLICT"
  | "DEDUPE_CONFLICT"
  | "CAPACITY"
  | "STALE_LEASE"
  | "OWNER_CONFLICT"
  | "OWNER_REVOKED"
  | "CANCELLED"
  | "INTERRUPTED"
  | "TIMEOUT"
  | "UNSUPPORTED_VERSION"
  | "UNAVAILABLE"
  | "TASK_MISMATCH"
  | "PROTOCOL"
>();
