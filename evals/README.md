# Do the skills help?

An agent that has never seen this repository gets a small application and one ticket, once with the skills of the package and once without. Tests that it does not know grade the result.

```sh
node evals/run.mjs prepare outbox /tmp/round/a
node evals/run.mjs prepare outbox /tmp/round/b --without-skills
# Let an agent do TICKET.md in each folder. It may read nothing outside of it.
node evals/run.mjs grade outbox /tmp/round/a
```

`pnpm test:evals` proves in CI that the ticket can be solved: the application alone passes none of the hidden tests, and the solution in the folder passes all.

## What came out so far

One round, December 2026, version 0.1.0, a small model, two agents each.

| Folder | Skills | Hidden tests | Types and own tests | Tokens | Tool calls |
| ------ | ------ | ------------ | ------------------- | ------ | ---------- |
| a      | yes    | 12 of 12     | fine                | 161k   | 17         |
| b      | yes    | 12 of 12     | fine                | 159k   | 27         |
| c      | no     | 12 of 12     | fine                | 160k   | 16         |
| d      | no     | 12 of 12     | fine                | 172k   | 28         |

**The skills made no measurable difference.** The types and the comments that ship with the package were enough for this ticket. Four runs are too few to say more, and the ticket may be too easy.

- Folder c had 11 of 12 at first. Its solution waits a moment before it asks again after `unknown`, and the test did not let time pass. The test was wrong and is fixed.
- The skills were longer in this round. They lost what they said twice afterwards, and no agent has worked with the short ones.
- The agents ran on one machine in one session, told to stay in their folder. Nothing enforced it.

A next ticket has to be one that fails without help, or it measures nothing.
