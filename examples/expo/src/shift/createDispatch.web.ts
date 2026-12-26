import { AppState, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import NetInfo from "@react-native-community/netinfo";
import { Shift } from "@priemskiyyy/shift";
import { createMockQueue } from "@priemskiyyy/shift/mock";
import { netInfo } from "@priemskiyyy/shift-netinfo";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import {
  CrewSession,
  createDispatchTasks,
  createFieldApi,
  createLabNetwork,
  createLabRuntime,
} from "example-shared";
import type { Dispatch } from "src/shift/Dispatch";
import type { DispatchMode } from "src/shift/DispatchMode";

// A page reload starts over: the web build keeps its queue and session journal in memory.
// The simulated server and the lab clock outlive every Dispatch, as in `createDispatch.ts`.
const queue = createMockQueue();
const records = new Map<string, string>();
const mode: DispatchMode = "web";
const api = createFieldApi();

const clock = createLabRuntime(
  reactNativeRuntime({
    appState: AppState,
    randomUUID: Crypto.randomUUID,
  }),
);

/** The web twin of `createDispatch.ts`: no SQLite and no background scheduler. Typed as `Dispatch`, which the type checker derives from the native file, so the two cannot drift apart. */
export const createDispatch = (): Dispatch => {
  const jobs = new Shift({
    namespace: "dispatch-v1",
    runtime: clock.runtime,
    queue,
    network: createLabNetwork(
      netInfo({ sdk: NetInfo, platform: Platform.OS }),
      api.lab,
    ),
    tasks: createDispatchTasks(api),
    limits: { concurrency: 2 },
  });

  return {
    mode,
    jobs,
    api,
    clock,
    session: new CrewSession({
      owners: jobs.owners,
      storage: {
        getItemAsync: async (key) => records.get(key) ?? null,
        setItemAsync: async (key, value) => {
          records.set(key, value);
        },
      },
      randomUUID: Crypto.randomUUID,
    }),
    start: () => jobs.start(),
    dispose: () => jobs.dispose(),
  };
};
