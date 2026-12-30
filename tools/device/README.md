# The app that collects device evidence

A private app that runs Shift's native cases on a real phone and writes every event into `Documents/evidence.jsonl` before it goes on, so a process that is killed still leaves its trace. [Verification](../../docs/verification.md#on-real-phones) says what was seen.

**Never ship it.** `modules/evidence-trigger` calls two private selectors of Apple's `BGTaskScheduler`, which Apple documents for a debugger only.

## Run a case

```sh
pnpm install && pnpm build
pnpm --filter device-evidence prebuild
cd tools/device && npx expo run:ios --device --configuration Release
```

Each case is a link: `shift-evidence://case/<name>`. The names are in `src/cases/runCase.ts`. Some come in pairs, with something in between that only a person or a script can do:

| Case                                       | Between the two                                                  |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `expo-engine`, `op-engine`, `owners`       | One link is enough                                               |
| `crash-write`, then `crash-read`           | Kill the process while the job runs                              |
| `restore-write`, then `restore-read`       | Close the app                                                    |
| `carried-read`                             | Install the build of `index.op.tsx` first, see below             |
| `wake-arm`, then `wake-read`               | Leave the phone on Wi-Fi and a charger, for a night on an iPhone |
| `expiration-arm`, then `expiration-finish` | Put the app into the background                                  |

`index.op.tsx` is an app with `op-sqlite` alone, which runs its cases at the start. Remove `expo-sqlite` and `@priemskiyyy/shift-expo-sqlite` from `package.json` and `expo-sqlite` from the plugins in `app.json`, install, prebuild, and build with `ENTRY_FILE=index.op.tsx`.

A debug wake on an iPhone starts from a file: push `{ "expireAfter": null }`, or a number of seconds after which the time of the system is over, as `Documents/plan.json` with `xcrun devicectl device copy to`, and launch the app. It does so once and deletes the file.

Read the journal with `xcrun devicectl device copy from` on an iPhone, or with `adb exec-out run-as` on Android, which needs `debuggable true` in the generated `android/app/build.gradle`.

A build after a change in `packages/` needs a new bundle. Gradle does not see that change: delete `android/app/build/generated/assets/react` first.

## What is in `evidence`

Raw journals of 28 to 30 December 2026, one event on each line. `launch` names the process.

| File                                  | Phone                                                                                                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `iphone-12-pro.jsonl`                 | iPhone 12 Pro, iOS 18.3                                                                                                                                                                               |
| `galaxy-a14.jsonl`                    | Samsung Galaxy A14, Android 15                                                                                                                                                                        |
| `galaxy-a14-hidden-app.jsonl`         | The same Galaxy with the fix of `shift-react-native` 0.1.0-rc.1: 14 wakes in one hidden process, forced with `cmd jobscheduler run`, that found no due job, and one from Android itself that ran four |
| `iphone-12-pro-reach.jsonl`           | The same iPhone on 29 December, with the network from Reach                                                                                                                                           |
| `galaxy-a14-reach.jsonl`              | The same Galaxy on 29 December, with the network from Reach                                                                                                                                           |
| `galaxy-a14-reach-forced.jsonl`       | The same Galaxy on 29 December, with the network from Reach: two forced wakes, one without a network and one with Wi-Fi                                                                               |
| `iphone-12-pro-cold-wake.jsonl`       | The same iPhone on 29 December, still with `shift-netinfo`: the one launch that iOS began by itself for a wake                                                                                        |
| `iphone-12-pro-durations.jsonl`       | The same iPhone in the evening of 29 December, with the build where a duration is a text                                                                                                              |
| `galaxy-a14-durations.jsonl`          | The same Galaxy in the evening of 29 December, with the build where a duration is a text                                                                                                              |
| `iphone-12-pro-own-wake.jsonl`        | The same iPhone and build later that evening: a wake that iOS began by itself                                                                                                                         |
| `iphone-12-pro-evening.jsonl`         | The same iPhone and build: a killed process, the installation binding and three tries of an expiration                                                                                                |
| `galaxy-a14-evening.jsonl`            | The same Galaxy and code: three wakes, a killed process, the installation binding, and a build with `op-sqlite` alone                                                                                 |
| `iphone-12-pro-night.jsonl`           | The same iPhone and build in the night to 30 December: 27 wakes that iOS began by itself                                                                                                              |
| `iphone-12-pro-op-sqlite.jsonl`       | The same iPhone and code on 30 December: a build with `op-sqlite` alone                                                                                                                               |
| `iphone-12-pro-op-sqlite-19.jsonl`    | The same iPhone in the evening of 30 December: a private copy of this app with `op-sqlite` 19.1.1 alone                                                                                               |
| `galaxy-a14-op-sqlite-19.jsonl`       | The same Galaxy with that copy                                                                                                                                                                        |
| `iphone-12-pro-sdk-58.jsonl`          | The same iPhone in the evening of 30 December, with a private copy of this app on Expo SDK 58.1.5: ten tries of an expiration                                                                         |
| `iphone-12-pro-sdk-58-own-wake.jsonl` | The same iPhone and copy: a wake that iOS began by itself                                                                                                                                             |
| `galaxy-a14-sdk-58.jsonl`             | The same Galaxy with that copy: three wakes from Android itself, forced ones, and the soft budget                                                                                                     |

- **Debug triggers.** On the iPhone `debug-launch` and `debug-expiration` name them, before 19:27 UTC. The wakes at 22:15 UTC, with the app open in front, and at 22:41 UTC, with the app hidden, came from iOS itself. On the Galaxy the wake at 19:26 UTC was forced over adb. Those at 19:41, 19:56, 20:14, 20:29, 20:44, 21:12, 21:42 and 22:39 UTC came from Android itself.
- **The expiration.** Of the two debug expirations only the one at 19:26 UTC came in the middle of a callback. The one at 19:23 UTC came 3 milliseconds after its end.
- **Cleared data.** The data of the app was cleared at 19:16 UTC on the iPhone and at 20:52 UTC on the Galaxy, so a job from before does not come back after it.
- **Cases that failed.** `op-engine` and `carried-read` failed on the iPhone at 19:14 UTC and passed at 21:59 UTC with the fix of `shift-sqlite` 0.1.0-rc.1. The first `crash-read` on each phone failed because the case itself looked at the wrong counter: it expected a stall, and a killed process counts as an interruption.
- **Two wakes without an end.** Those of 21:12 and 21:42 UTC on the Galaxy started and never finished. That is the bug that `shift-react-native` 0.1.0-rc.1 fixes.
- **The journals with Reach.** The times above are of 28 December. On 29 December the wake at 10:43 UTC on the Galaxy came from Android itself, after `am kill`. The one at 10:30 UTC on the iPhone came from the debug trigger. Six of its seven pairs of jobs were queued on 28 December, by the build with `shift-netinfo`.
- **The forced wakes.** Both wakes in `galaxy-a14-reach-forced.jsonl` were forced over adb, at 10:28:02 UTC without a network and at 10:28:09 UTC with Wi-Fi. The journal itself does not name the network. The next run cleared the data of the app, so these ten lines were taken from the terminal, not pulled as a file. `background-status` is missing, and so is what came before `mounted`, such as `launch`.
- **The cold wake of iOS.** `iphone-12-pro-cold-wake.jsonl` holds the 80 lines of one launch, at 08:59 UTC on 29 December. No debug trigger is among them, and nothing was sent to the phone at that time. The build was the one with `shift-netinfo`, so this wake says nothing about Reach.
- **The update.** The two journals with `durations` begin after the app with the network from Reach was updated without clearing its data. The wake at 18:43 UTC on the Galaxy came from Android itself, and the one at 18:31 UTC on the iPhone from the debug trigger. The queues were copied from the phones before and after and compared byte for byte. The copies are not in this folder.
- **A wake of iOS for a suspended app.** `iphone-12-pro-own-wake.jsonl` holds the 18 lines of one launch. The app was armed at 19:02 UTC and hidden 13 seconds later, and the callback came at 19:17 in the same process. No debugger was attached.
- **The evening.** Of the three debug expirations only the one at 19:44 UTC came in the middle of a callback. At 19:42 UTC the callback was over before it. At 19:41 UTC the journal of that launch ends one second after the start, before the signal. The three wakes on the Galaxy, at 19:00, 19:16 and 19:32 UTC, came from Android itself, in a process whose app was hidden since 18:45. The launch at 19:54:12 UTC is the build of `index.op.tsx`, and the next one is the app with both libraries, installed over it.
- **The night.** The first launch in `iphone-12-pro-night.jsonl` armed the app, and `SIGKILL` ended it at 19:46:13 UTC. The second one is the process that iOS started at 20:01:17 UTC, with all 27 wakes. The third one is `wake-read` in the morning, started over the cable. Nothing was sent to the phone in between, and no debug trigger is among the lines.
- **`op-sqlite` on the iPhone.** The launch at 09:22:17 UTC is the build of `index.op.tsx`. The next one is the app with both libraries, installed over it.
- **Expo SDK 58.** The app in this folder is still on SDK 57. The copy has the same cases, with `await` where `expo-file-system` 58 needs it. In `iphone-12-pro-sdk-58.jsonl` the data was cleared before 16:24:15 UTC. The seven expirations after that came in the middle of a callback. Before it, the one at 16:19:59 UTC never came, because the process was suspended, and those at 16:20 and 16:23 UTC came after the callback had ended. In `iphone-12-pro-sdk-58-own-wake.jsonl` the launch at 16:28:40 UTC is a debug trigger that found no task, and the wake at 17:40 UTC came from iOS itself. In `galaxy-a14-sdk-58.jsonl` the wakes at 16:44, 16:59 and 17:14 UTC came from Android itself, and the others were forced over adb.
