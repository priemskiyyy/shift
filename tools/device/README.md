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
| `carried-read`                             | Install the build of `index.op.tsx` first, without `expo-sqlite` |
| `wake-arm`, then `wake-read`               | Leave the phone on Wi-Fi and a charger, for a night on an iPhone |
| `expiration-arm`, then `expiration-finish` | Put the app into the background                                  |

Read the journal with `xcrun devicectl device copy from` on an iPhone, or with `adb exec-out run-as` on Android, which needs `debuggable true` in the generated `android/app/build.gradle`.

A build after a change in `packages/` needs a new bundle. Gradle does not see that change: delete `android/app/build/generated/assets/react` first.

## What is in `evidence`

Raw journals of 28 December 2026, one event on each line. `launch` names the process.

| File                          | Phone                                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `iphone-12-pro.jsonl`         | iPhone 12 Pro, iOS 18.3                                                                                                             |
| `galaxy-a14.jsonl`            | Samsung Galaxy A14, Android 15                                                                                                      |
| `galaxy-a14-hidden-app.jsonl` | The same Galaxy with the fix of `shift-react-native` 0.1.0-rc.1: 14 wakes in one hidden process, forced with `cmd jobscheduler run` |

- **Debug triggers.** On the iPhone every wake is one: `debug-launch` and `debug-expiration` say so. On the Galaxy the wake at 19:26 UTC was forced over adb. Those at 19:41, 19:56, 20:14, 20:29, 20:44, 21:12 and 21:42 UTC came from Android itself.
- **Cases that failed.** `op-engine` and `carried-read` failed on the iPhone at 19:14 UTC and passed at 21:59 UTC with the fix of `shift-sqlite` 0.1.0-rc.1. The first `crash-read` on each phone failed because the case itself looked at the wrong counter: it expected a stall, and a killed process counts as an interruption.
- **Two wakes without an end.** Those of 21:12 and 21:42 UTC on the Galaxy started and never finished. That is the bug that `shift-react-native` 0.1.0-rc.1 fixes.
