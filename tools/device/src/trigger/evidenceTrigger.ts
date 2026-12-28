import { requireOptionalNativeModule } from "expo";

type EvidenceTrigger = {
  simulateLaunch: (identifier: string) => Promise<boolean>;
  simulateExpiration: (identifier: string) => Promise<boolean>;
  pendingRequests: () => Promise<string[]>;
};

/** Null on Android, where adb starts the job from outside. */
export const evidenceTrigger =
  requireOptionalNativeModule<EvidenceTrigger>("EvidenceTrigger");
