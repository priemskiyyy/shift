# Shift skill spec

Shift stores typed jobs and runs them when the host allows it. The skills teach agents to keep three things apart that look like one: a stored job, an execution, and what happened on a server.

## Domains

| Domain             | Description                                                                                     | Skills        |
| ------------------ | ----------------------------------------------------------------------------------------------- | ------------- |
| Work that survives | Declaring tasks, enqueueing jobs, writing handlers that can run again, accounts and tests.      | durable-jobs  |
| Adapters           | Storage, scheduling, network evidence and host runtimes that the shipped packages do not cover. | write-adapter |

## Skill Inventory

| Skill         | Type | Domain   | Package       | Failure modes |
| ------------- | ---- | -------- | ------------- | ------------- |
| durable-jobs  | core | jobs     | packages/core | 5             |
| write-adapter | core | adapters | packages/core | 3             |

## Failure Mode Inventory

### durable-jobs (5 failure modes)

| #   | Mistake                                           | Priority | Source                                             |
| --- | ------------------------------------------------- | -------- | -------------------------------------------------- |
| 1   | Telling the user that unknown failed              | CRITICAL | docs/tasks.md#the-three-answers                    |
| 2   | Leaving the jobs of an account behind at sign-out | CRITICAL | docs/ownership.md#login-and-logout                 |
| 3   | Believing that a job runs once                    | HIGH     | docs/tasks.md#effects-and-idempotency              |
| 4   | Catching the error of a handler                   | HIGH     | docs/troubleshooting.md#a-job-failed               |
| 5   | Changing a schema under the same version          | MEDIUM   | docs/tasks.md#changing-a-task-that-has-jobs-queued |

### write-adapter (3 failure modes)

| #   | Mistake                                | Priority | Source                                        |
| --- | -------------------------------------- | -------- | --------------------------------------------- |
| 1   | Calling a lost commit a failure        | CRITICAL | docs/writing-an-adapter.md#a-queue-adapter    |
| 2   | Handing an option over that is not set | HIGH     | packages/adapters/op-sqlite/src/opSqlite.ts   |
| 3   | Reading a missing answer as no         | HIGH     | docs/writing-an-adapter.md#a-network-provider |
