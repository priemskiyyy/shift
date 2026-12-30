---
description: "What Shift's checks prove and what they do not: unit, conformance and fault tests, mutation probes, lint probes, packed consumers, the ten native device records that gate a stable release, and the runs that never happened."
---

# Verification and release evidence

```sh
pnpm check            # build, types, ESLint, lint probes, Prettier, tests with coverage
pnpm test:mutation    # remove a safety guard, expect the tests to fail
pnpm attack           # long orders, random stories, races, killed processes and planted mistakes (minutes, needs Bun)
pnpm test:package     # install the packed tarballs into a clean consumer
pnpm test:peers       # type-check the SDK contracts against the ends of every peer range (network)
pnpm test:expo        # bundle the Expo example for iOS and Android
pnpm build:docs       # build this documentation
pnpm verify:docs      # pages, frontmatter, links and anchors in every public Markdown file, no em dashes
pnpm verify:snippets  # typecheck every documented example against the built packages
pnpm verify:release   # release metadata, and a report of the native device records
```

`pnpm check:release` runs `check`, `test:package`, `test:expo`, `build:docs`, `verify:docs`, `verify:snippets`, `verify:release` and `test:mutation` in that order. CI runs `test:examples` as a separate job, and `attack` every night. Local checks and device acceptance answer different questions. A passing local run says nothing about the operating system's scheduler or the SQLite engine inside a device build.

## What each check proves

| What                                                       | How it is checked                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution, retries, checkpoints, ownership, queue protocol | Unit tests over the mock runtime and queue, with no sleeps. Coverage must stay at 90% lines, statements and functions and 85% branches.                                                                                                                                                                                                                                                                                                                              |
| Queue adapters                                             | The shared `testQueueAdapter` suite: the SQLite engine over real `node:sqlite` connections in worker threads, in WAL mode and in DELETE mode (each selected by reporting a SQLite version, so the run does not depend on the Node build), and `opSqlite` through a module shaped like op-sqlite over the same real SQL.                                                                                                                                              |
| SQLite fault handling                                      | Tests that lose a real `COMMIT` acknowledgement, roll back a failed insertion, preserve corrupt and future-protocol rows, refuse a future protocol before touching the journal, kill a process inside a write transaction, fail a busy database once with the driver error as the cause, open one fresh file from several connections at once, and keep the limits another session stored when a connection is replaced.                                             |
| Safety guards that matter                                  | `pnpm test:mutation` plants each mistake in `scripts/mutants.mjs` in turn, without changing a file (the lease fence, the receipt fingerprint, the owner revision, the migration and timeout fixes, the dedupe and prototype-key checks, the SQLite commit and busy-timeout handling) and fails if the behavioral tests do not.                                                                                                                                       |
| Command sequences                                          | Seeded generated sequences assert monotonic revisions, stable terminal states and stale-writer rejection. Fingerprint and UTF-8 tests compare against Node's own SHA-256 and `TextEncoder`.                                                                                                                                                                                                                                                                          |
| One table of jobs                                          | After every act the storage has to say the same as a simple table in memory that is written from these docs: every short order of enqueue, run, cancel, crash, restart, sign-out, a lost answer, a full disk and a clock that is set, and random stories of 40 acts, over the mock queue and over real `node:sqlite` in WAL and in DELETE mode.                                                                                                                      |
| Two processes at once                                      | Two Shifts with slots of their own over one mock storage, while handlers return, throw and save, the storage holds its answers back, an owner signs out, the application leaves the foreground and leases end. Every act after each of ten beginnings in `pnpm check`, every two acts and random races with Tear in `pnpm attack`. Both processes live in one JavaScript thread there. Real processes that are killed are `sqlite.process.test.ts`.                  |
| The public types                                           | Negative type contracts with `@ts-expect-error`: invented task names, schema output passed to `enqueue`, a missing owner, relative and absolute timing together, output read before success.                                                                                                                                                                                                                                                                         |
| SDK structural types                                       | `*.contracts.ts` files assert that the real `expo-sqlite`, `op-sqlite`, `expo-background-task`, `expo-task-manager` and `react-native` modules extend each adapter's `Like` types, and that a real `Reach` extends `ReachLike`.                                                                                                                                                                                                                                      |
| Style and platform rules                                   | ESLint, and `pnpm test:lint`, which runs a probe for each ban (`any`, `unknown`, `readonly`, casts, non-null assertions, enums, `switch`, the `void` operator and others) and fails if one stops firing.                                                                                                                                                                                                                                                             |
| React binding                                              | jsdom tests: hooks hydrate without starting work, a missing handle answers `null`, Strict Mode cleans up, and the status hook never opens storage.                                                                                                                                                                                                                                                                                                                   |
| Devtools                                                   | Tests that the model is passive, bounded to the newest page, frozen, and free of payloads and effect keys.                                                                                                                                                                                                                                                                                                                                                           |
| Network evidence                                           | A real `Reach` over a scripted source: a wake that finds it closed, a source that never opens, never answers or fails, a network that comes back, and who holds it open for how long. A table of the states that NetInfo reports on Android and iOS runs through the real `reach-netinfo` over a fake NetInfo and says which gated jobs run, with `internet: "reported"` and with `"ignore"`.                                                                        |
| The published packages                                     | `pnpm test:package` runs publint in strict mode, packs the eight packages, rejects `any`, `unknown` and `readonly` in their declarations, installs the tarballs into an isolated consumer, and compiles and runs a typed task under Bundler and NodeNext resolution, on TypeScript 5.4, 5.8, 6 and 7, with `exactOptionalPropertyTypes` on and off. It also compiles a 200-task registry, and stages each tarball with a `SHA256SUMS` file for the publish workflow. |
| This documentation                                         | VitePress builds every page, `pnpm verify:docs` checks frontmatter, one h1 and sidebar reachability of each page, links and anchors in every public Markdown file, and em dashes, and `pnpm verify:snippets` typechecks every example that is not marked a fragment.                                                                                                                                                                                                 |
| The example in a browser                                   | `pnpm test:examples` builds the Expo example for the web and drives it in Chromium with Playwright: a lost answer is retried, a rejected request fails for good, a job killed mid-run resumes from its checkpoint and the simulated server applies every page once, and skipping the clock past a running lease recovers the job. It exercises the web build, not a device.                                                                                          |
| The Expo example                                           | `pnpm test:expo` exports the complete example for iOS and Android. That proves the module graph bundles. It does not launch the app or deliver a background callback.                                                                                                                                                                                                                                                                                                |

The workspace installs one version of each SDK, so the contracts above only speak for that version. `pnpm test:peers` installs the lowest and the highest version every adapter's peer range admits, and the first version above it, into a scratch directory and runs the same `*.contracts.ts` against them. A failure inside the range is a broken claim and fails the run. Above the range it is information. The command needs the network and the built packages, and it is not part of `check:release`. It checks types, not behavior.

## Native matrix

`compatibility.json` records the exact SDK versions Shift was built against and one record for each required native case. All ten are `verified`. A record names the journal of the run, and `trigger` says whether a debug trigger or the operating system itself began the wake.

Before a stable release, each of these needs a record with `status: "verified"`, and an `artifact`, `device`, `os` and `date`:

| Record                    | Case                                                                                                                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ios-cold-start`          | A native callback on a cold iOS launch rebuilds the registry, with or without a mounted view.                                                                                                                                      |
| `ios-expiration`          | What the app may do after the OS suspends it mid-callback, and that the 20 second soft budget plus lease recovery keep the queue consistent. The pinned Expo SDK never emits the expiration event, so this is not a listener test. |
| `ios-natural-wake`        | The operating system delivered a wake without a debug trigger.                                                                                                                                                                     |
| `android-cold-start`      | A headless callback rebuilds the registry on a cold Android launch.                                                                                                                                                                |
| `android-process-death`   | A killed process leaves a job that is recovered after its lease expires.                                                                                                                                                           |
| `android-natural-wake`    | The operating system delivered a wake without a debug trigger.                                                                                                                                                                     |
| `device-owner-isolation`  | An account switch on a device fences the previous owner generation.                                                                                                                                                                |
| `device-sqlite-engine`    | The SQLite version, journal and synchronous level a device build actually loaded.                                                                                                                                                  |
| `device-op-sqlite-engine` | The same facts for a device build over op-sqlite, which should select WAL.                                                                                                                                                         |
| `restore-binding`         | A restored database refuses claims until the installation binding is verified.                                                                                                                                                     |

`pnpm verify:release` reads these records. Run on its own, it checks every package's release metadata and reports how many of the ten are verified, without failing. Run with `RELEASE_TAG` set, as the publish workflow does, it also refuses a stable version while any record is missing. A prerelease version published as a GitHub prerelease is not held back by them. See [RELEASING.md](https://github.com/priemskiyyy/shift/blob/main/RELEASING.md). Record the SDK and bundle versions with each result, use a rebuilt development or production-like binary and never Expo Go, and keep a debug trigger and a naturally delivered wake as separate evidence. A natural window in which no callback arrived is a valid recorded outcome, and it is neither a pass nor evidence of exact scheduling.

Also exercise unavailable and restricted registration, whether iOS still holds a pending background task request after a `registered: true` observation (scheduling errors are swallowed in native code), network-gated work from a cold wake under `internet: "ignore"` and `"reported"`, changed scheduler options, a reboot with locked credentials, a logout during an effect, foreground and native overlap, long-lived SQLite readers, and the `Info.plist` and Android configuration of the built binary.

## On real phones

On 28 December 2026 a private app, [`tools/device`](https://github.com/priemskiyyy/shift/tree/main/tools/device), ran the native cases as release builds on an iPhone 12 Pro with iOS 18.3 and on a Samsung Galaxy A14 with Android 15:

- **Engines.** `expo-sqlite` loaded SQLite 3.50.3 with the DELETE journal, and `op-sqlite` loaded 3.53.4 with WAL. In one iOS app with both, `op-sqlite` first got the wrong journal. That is fixed in `shift-sqlite` 0.1.0-rc.1, and the fix was run on the same iPhone.
- **A killed process.** A job of 20 steps was killed in the middle on both phones. About a minute after its last step the next process went on from its checkpoint, repeated no step, and counted one interruption.
- **Owners and the installation binding.** Both cases passed on both phones. The database was not moved from one phone to another: the case opens the same file with another installation identity.
- **Wakes on Android.** The operating system began eight. Five started a new process, ran the due jobs in one or two seconds and ended. Two came while the app was open and hidden, ran one job each and hung. That is fixed in `shift-react-native` 0.1.0-rc.1: with it, the eighth found the app hidden for 17 minutes, ran four jobs and ended after 1.2 seconds. 14 forced wakes without a due job ended in one hidden process too. [What still needs a timer](expo.md#the-backgroundtask-scheduler) does not work there.
- **Wakes on iOS.** The journal holds two that the operating system began, each about 16 minutes after the last launch, on a charger. One found the app hidden, ran four jobs, two of them gated by the network, and ended after 0.2 seconds. One came while the app was open in front. That day a cold launch was only seen with Apple's debug trigger: its jobs ran right after the view was mounted. When the trigger said that the time was up, JavaScript heard nothing, as read in the source of Expo. The soft budget ended the callback, and the queue finished both jobs later.

On 29 December 2026 at 08:59 UTC iOS began a wake by itself for an app whose process was gone. The callback started 15 milliseconds after the launch. 38 plain jobs and 38 gated by the network, which had become due during the night, ran in 2.2 seconds.

Those wakes read NetInfo through `shift-netinfo`, which Reach has replaced since. Later that day the same phones ran the case `wake-arm` with the network from Reach, through `reach-netinfo` with `internet: "ignore"`:

- **Android.** The process was killed with `am kill`. The operating system began a wake 15 minutes after the registration, in a new process. One plain job and one gated by the network ran, and the callback ended after 0.9 seconds. Before that, two wakes were forced over adb while the app was hidden. Without a network the plain job ran and the gated one stayed. Seven seconds later, with Wi-Fi, the gated one ran.
- **iOS.** Apple's debug trigger began a wake on a cold launch in the background. Seven plain jobs and seven gated ones ran in 0.2 seconds. Six of each were queued the day before, by the build with `shift-netinfo`.

In the evening of the same day both phones got the build in which a duration is a text. It was installed over the build in which it was an object, with jobs in the queue and without clearing anything:

- **The queues.** After the update and the first launch, the 292 jobs on the iPhone and the 96 on the Galaxy were byte for byte the same.
- **Android.** The operating system began a wake in a new process. The two jobs that were due, one of them gated by the network, ran once each, and the callback ended after 3.2 seconds. The other 94 did not change.
- **iOS.** Apple's debug trigger began a wake on a cold launch in the background. The 96 jobs that were due, 48 of them gated, ran once each in 0.7 seconds. The other 196 did not change. They had become due in the eight hours before, and iOS had begun no wake in that time.
- **Cases.** `expo-engine` and `owners` passed on both phones.

At 19:17 UTC iOS began a wake by itself with that build. The app had gone to the background 15 minutes before, on a charger and on Wi-Fi, and its process was still there. Four plain jobs and four gated ones ran one after the other, and the callback ended after 0.6 seconds.

Until 19:55 UTC the same evening, with that code:

- **A hidden app on Android.** The operating system began three wakes by itself while the app was open and hidden, all in one process. Two ran a plain job and a gated one, the other ran no job, and each ended in less than a second.
- **A killed process.** The job of 20 steps was killed after five steps on the iPhone and after one on the Galaxy. About a minute after its last step the next process went on from its checkpoint, repeated no step, and counted one interruption.
- **The installation binding.** On both phones another installation left the job queued and could not bind the queue to itself. The job ran once the right installation was verified.
- **An expiration on iOS.** Apple's debug trigger said that the time was up 0.4 seconds after the callback began. JavaScript heard nothing, and the journal has no line until the app was opened nine seconds later. The soft budget ended the callback 19 seconds after its start, and the queue finished both jobs later.
- **`op-sqlite` on Android.** In an app without `expo-sqlite` it loaded 3.53.4 with WAL, ran a job, and found it again after the file was reopened. Then the app with both libraries was installed over it, and `op-sqlite` opened the queue of the first one there.

In the night to 30 December iOS woke the iPhone's app by itself, with the same code:

- **A cold start.** The process was killed with `SIGKILL` at 19:46 UTC, with the app hidden. At 20:01 UTC iOS started a new one in the background, and the callback began 11 milliseconds after its first line in the journal. Three plain jobs and three gated ones ran, and the callback ended after 0.8 seconds.
- **The rest of the night.** 26 more wakes came until 09:11 UTC, all in that process. The app asks for one after 15 minutes, and they came 30 to 32 minutes apart. Each ended in less than a second, and none was cut off.
- **The jobs.** In the 27 wakes 86 plain jobs and 86 gated ones ran, each of them once. That is counted in the journal. The case `wake-read` lists 200 jobs of the queue, all succeeded, but only 10 of the 172 are among them.
- **The conditions.** The phone was on a cable all night. Whether it was locked is not known.

On 30 December at 09:22 UTC the iPhone ran `op-sqlite` with that code too. In an app without `expo-sqlite` it loaded 3.53.4 with WAL, ran a job, and found it again after the file was reopened. Then the app with both libraries was installed over it, and `op-sqlite` opened the queue of the first one there.

At 19:05 UTC both phones ran `op-sqlite` 19.1.1 alone, in a private copy of that app. It loaded SQLite 3.55.0 with WAL, ran a job, and found it again after the file was reopened.

That evening the [Expo example](https://github.com/priemskiyyy/shift/tree/main/examples/expo) ran on the Galaxy too, as a release build with `expo-sqlite`, `shift-react` and `shift-devtools`. Its server, the lost answer and the offline switch are simulated inside of the app. The results were read from the screen, so there is no journal:

- **A report of six pages.** The server applied each page once, and the screen followed the job from queued to done.
- **A lost answer.** The answer to page 1 was lost. The job sent page 1 again, and the server ignored it as a duplicate.
- **Offline.** The job waited. `am force-stop` ended the process in that time, and after the next start, online, the job finished.
- **A killed process.** `am force-stop` came 2 seconds into a report. After the start the job still stood as running, because its lease had not ended. It was done 70 seconds after it was queued, and the new process sent only pages 2 to 6.
- **Another crew.** The crew was changed 2 seconds into a report. The job was cancelled, and the screen said that the crew session had ended.
- **The kill button.** It disposes the Shift and creates the next one in the same process. It was pressed about 9 seconds into a report, which was done 4 seconds later. The server applied each page once.
- **Background delivery.** With the switch on, the app showed the task as registered, and `dumpsys jobscheduler` listed a job for it with a delay of 15 minutes that needs a network. With the switch off, the app showed it as not registered. No wake was waited for in this app.

On 30 December iOS woke the evidence app nine more times, with the app hidden, between 09:37 and 11:58 UTC. They came 15 to 24 minutes apart, all in one process, and each ended in less than 0.2 seconds.

In the afternoon the Expo example of 0.1.0 ran on the iPhone, also as a release build, with SQLite 3.50.3 and the DELETE journal. The results were read from the screen:

- **A report of six pages.** The server applied each page once.
- **A lost answer.** The answer to page 1 was lost. The job sent page 1 again, the server ignored it as a duplicate, and pages 2 to 6 were applied once.
- **Offline.** The job waited. `SIGKILL` ended the process in that time, and after the next start, online, the job was done.
- **A killed process.** `SIGKILL` came about 2 seconds into a report. After the start the job still stood as running, with 1 of 6 pages sent. A minute later it was done, and the new process had sent only pages 2 to 6.
- **Another crew.** The crew was changed while a report ran. The job was cancelled, and the screen said that the crew session had ended.
- **The kill button.** It was pressed 3 seconds into a report, which was done and confirmed afterwards.
- **Background delivery.** With the switch on, the app showed the task as registered, and with the switch off as not registered. No wake was waited for in this app.

Later that day `shift-react-native` 0.1.1 ran on both phones with React Native 0.88.2, in a private app on Expo SDK 58.1.5. A job waited in SQLite without a network and ran with one, twice on each phone. The app replaced one on Expo SDK 57 and kept its database.

`shift-react-native` 0.1.1 also ran on both phones with React Native 0.89.1, in that app on the beta of Expo SDK 59 (59.0.7), on Android with R8. The job waited without a network and ran with one, twice on each phone.

`shift-expo-sqlite` 0.1.1 ran in the same apps with `expo-sqlite` 58.0.20. Both phones loaded SQLite 3.53.3 and used the WAL journal, also for the file that the app on SDK 57 had written with DELETE. In the Expo example on SDK 58 the process was ended hard about 3 seconds into a report of six pages, with `SIGKILL` on the iPhone and `am force-stop` on the Galaxy. After the start the job still stood as running, with 2 pages sent on the iPhone and 1 on the Galaxy. After the lease of a minute it was done, and the new process had sent only the pages that were missing. That an app on SDK 57 refuses the converted file was seen on a simulator and an emulator.

`shift-expo-background-task` 0.1.1 with `shift` 0.1.1 ran in the evidence app on Expo SDK 58.1.5 the same evening, on both phones:

- **An expiration on iOS.** Apple's debug trigger said that the time was up 0.4 seconds after the callback began, in seven launches in the background. Each time JavaScript heard it after 2 or 3 milliseconds. All eight interruptions were stored within 20 milliseconds, and the callback ended after them. Later the app was opened, and both jobs succeeded.
- **A suspended app on iOS.** With the trigger set to 3 seconds iOS suspended the app before it, within about a second of the launch. The next process took the two jobs over after their lease.
- **Wakes on Android.** The operating system began three by itself, about 15 minutes apart, each in a new process after `am kill`. Two of them ran a plain job and a gated one, the third had none due, and each callback ended in less than 0.6 seconds. A wake that was forced over adb while the app was hidden ran both jobs too.
- **The soft budget on Android.** In a process that a wake had started, the interruption was stored after 19 seconds, and then the callback ended. With the app open and hidden the timers stopped about five seconds after it was hidden, as on SDK 57, and the budget with them. The callback ended 8 milliseconds after the app was opened again.
- **A wake on iOS.** iOS began one by itself at 17:40 UTC, 20 minutes after the app was hidden, in the process that was still there. Three plain jobs and three gated ones ran once each, and the callback ended after 0.3 seconds. Before that the app was hidden for 51 minutes, and iOS began none.

## What was never run

- No other phone, and no other version of iOS or Android.
- An update from Expo SDK 57 to 58 with `shift-expo-background-task` in the app, and an expiration that iOS begins by itself.
- With the network from Reach: a wake without a network on the iPhone, and `internet: "reported"` on either phone.
- Battery behavior and memory use are not measured. How often a system wakes an app was counted in one night and one morning on one iPhone, and that promises nothing for another day or phone.

## Operational limits

Shift cannot terminate a JavaScript handler, commit domain data to another database atomically, undo a remote effect, infer credential authorization from queue metadata or promise when the operating system wakes the app. The native adapters expose narrowly verified SDK contracts, and device behavior stays subject to the evidence above.
