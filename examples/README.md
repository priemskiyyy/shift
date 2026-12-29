# Examples

Shift Dispatch is a field-inspection app: crews submit reports and photos to a simulated server, and Shift keeps every one of them safe until the server confirms it.

| Example            | Run                              | What it shows                                                                            |
| ------------------ | -------------------------------- | ---------------------------------------------------------------------------------------- |
| [`expo`](expo)     | `pnpm --filter example-expo web` | The whole tour in one app: send, break it, watch it happen, and how Shift delivers.      |
| [`shared`](shared) | Used by the app                  | The two tasks, the simulated server, the crew session, the lab, and the words on screen. |

Run it on a device with `pnpm --filter example-expo ios` or `android`. Every example needs `pnpm install` and `pnpm build` first.

## Try it

1. Open the app. Ada is already picked, so press **Submit a report**. The job row says what it is doing, and the receipt keeps three facts apart: accepted, executed and confirmed.
2. While it runs, press **Kill the app**. The app dies, restarts from storage and the report resumes from its last page. **What the server saw** shows every page applied once.
3. Flip **Go offline** and submit again. Shift waits without trying, and resumes the moment the device is back.
4. Flip **Server is down**, **Fail next request**, **Reject next request** or **Lose the answer** and read how each ends. Only a rejection is final; a lost answer is retried and the server ignores the repeat.
5. While a report runs, press **Fast-forward 60 s** to expire its lease. Shift takes the job back and replays it, and the server answers the replayed page as a duplicate.
6. Switch to **Grace** while a report runs: Ada's session ends and her job is cancelled.

## Where to look

| To learn                                                                    | Read                                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Task definitions: validators, retry, checkpoints, yielding, idempotent keys | `shared/src/tasks/createReportTask.ts`, `createPhotoTask.ts`                                   |
| Enqueue answers and recovering an unknown one with its request ID           | `shared/src/tasks/enqueueRecovering.ts`, `expo/src/state/applicationReducer.ts`                |
| Owners: ending one crew's session without touching another's jobs           | `shared/src/session/CrewSession.ts`                                                            |
| The network from Reach, and how the lab overrides it                        | `shared/src/network/createLabNetwork.ts`, `expo/src/shift/createDispatch.ts`                   |
| SQLite storage, the background task and registering it before React mounts  | `expo/index.tsx`, `expo/src/shift/createDispatch.ts`                                           |
| The React bindings: `Register`, `useJob`, `useJobs` and `useShiftStatus`    | `expo/src/shift/Register.ts`, `Hero`, `JobList` and `DeliveryCard` under `expo/src/components` |
| Watching Shift without asking it to run anything                            | `expo/src/components/TimelineCard`, which uses the devtools inspector                          |

## Real and simulated

| Real                                                           | Simulated                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------ |
| The queue, retries, leases, checkpoints and owners are Shift's | The field server and its faults, which only the lab switches |
| On a device: SQLite storage, NetInfo and background tasks      | The clock jump and the app restart, which the lab performs   |

The web preview keeps its queue in memory, so a reload starts over, and it has no background scheduler. Durability across restarts and OS-scheduled wakes need a device: see `docs/verification.md`. The example ran on a Samsung Galaxy A14, and not on an iPhone.

## Run it

The Expo app is named "Shift Dispatch" on purpose. Expo names the iOS target and its Swift module after the app, and a module named `Dispatch` collides with Apple's own `Dispatch` module and fails to compile. `examples/expo/src/appConfig.test.ts` guards the name.

```sh
pnpm install
pnpm build
pnpm --filter example-expo web      # web, in memory
pnpm --filter example-expo ios      # native, SQLite and background tasks
pnpm --filter example-expo android
```

## Checks

```sh
pnpm test:examples   # builds the web export, then drives it in Chromium at 375 and 1280 px
pnpm test:expo       # bundles for iOS and Android with Metro
```
