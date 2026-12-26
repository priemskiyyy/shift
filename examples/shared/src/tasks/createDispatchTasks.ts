import type { FieldApi } from "../types/FieldApi";
import { createPhotoTask } from "./createPhotoTask";
import { createReportTask } from "./createReportTask";

/** The task registry every platform passes to its Shift. */
export const createDispatchTasks = (api: FieldApi) => ({
  report: createReportTask(api),
  photo: createPhotoTask(api),
});
