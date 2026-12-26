// @vitest-environment node
import { accepted } from "@priemskiyyy/shift/mock";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

import { ShiftProvider } from "src/context/ShiftProvider";
import { createShift } from "src/hooks/shift.fixture";
import { useJob } from "src/hooks/useJob";
import { useJobs } from "src/hooks/useJobs";
import { useShift } from "src/hooks/useShift";
import { useShiftStatus } from "src/hooks/useShiftStatus";

test("a server render reads uninitialized, whatever this process has already loaded", async () => {
  const { jobs, runtime } = createShift();
  const job = accepted(await jobs.task("work").enqueue());
  const query = jobs.query({ limit: 10 });

  await job.read();
  await query.read();
  await jobs.ready();
  await runtime.flush();
  expect(job.get().status).toBe("ready");
  expect(query.get().status).toBe("ready");
  expect(jobs.status.get().status).toBe("ready");

  const Probe = () => {
    useShift();

    return (
      <span>{`${useJob(job)?.status}:${useJobs(query)?.status}:${useShiftStatus().status}:${useJob(null)}`}</span>
    );
  };

  const html = renderToString(
    <ShiftProvider shift={jobs}>
      <Probe />
    </ShiftProvider>,
  );

  expect(typeof window).toBe("undefined");
  expect(html).toBe(
    "<span>uninitialized:uninitialized:uninitialized:null</span>",
  );
  await jobs.dispose();
});
