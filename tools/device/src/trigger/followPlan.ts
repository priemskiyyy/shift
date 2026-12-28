import { File, Paths } from "expo-file-system";
import { z } from "zod";
import { record } from "src/journal/record";
import { evidenceTrigger } from "src/trigger/evidenceTrigger";
import { pause } from "src/utils/pause";

const WORKER = "com.expo.modules.backgroundtask.processing";

const planSchema = z.object({
  /** Seconds after the trigger at which the system's time is declared over. */
  expireAfter: z.number().nullable(),
});

/** Does once what a `plan.json` pushed onto the phone asks for. Without one, every wake is the system's own. */
export const followPlan = async () => {
  const file = new File(Paths.document, "plan.json");

  if (!file.exists || evidenceTrigger === null) {
    return;
  }

  const { expireAfter } = planSchema.parse(JSON.parse(file.textSync()));

  file.delete();
  record("plan-found", { expireAfter });

  const sent = await evidenceTrigger.simulateLaunch(WORKER);

  record("debug-launch", { sent });

  if (expireAfter === null) {
    return;
  }

  await pause(expireAfter * 1000);

  const expired = await evidenceTrigger.simulateExpiration(WORKER);

  record("debug-expiration", { sent: expired });
};
