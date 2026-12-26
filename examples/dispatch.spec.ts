import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const WIDTHS = [375, 1280];

const open = async (page: Page, width: number) => {
  const errors: string[] = [];

  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Submit a report" }),
  ).toBeEnabled();

  return errors;
};

const hasHorizontalScroll = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );

const flip = (page: Page, name: RegExp) =>
  page.getByRole("switch", { name }).click();

const guide = (page: Page) =>
  page.getByRole("list", { name: "How to use this page" });

// The glossary names every state, so a state is only evidence inside a job row.
const newestJob = (page: Page) =>
  page.getByRole("list", { name: "Jobs" }).getByRole("listitem").first();

const receipt = (page: Page) =>
  page.getByRole("region", { name: "Latest receipt" });

const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" });

// What the simulated server answered, one line per request.
const requests = (page: Page, text: RegExp | string) =>
  page.getByRole("region", { name: "What the server saw" }).getByText(text);

const done = (page: Page) =>
  expect(newestJob(page).getByText("Done", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

test("the first screen needs no setup: Ada is picked and nothing is done yet", async ({
  page,
}) => {
  const errors = await open(page, 375);

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Field reports that survive dead zones",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: "Ada", exact: true }),
  ).toBeChecked();
  await expect(page.getByText(/Ada is active/)).toBeVisible();
  await expect(guide(page).getByRole("listitem")).toHaveCount(3);
  await expect(guide(page).getByText("Done", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Web preview/)).toBeVisible();
  await expect(page.getByText("0 in progress")).toBeVisible();
  await expect(
    page.getByText(/the job would stay locked to the dead run for 60 s/),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(4);
  expect(errors).toEqual([]);
});

for (const width of WIDTHS) {
  test(`a report runs to a confirmed receipt without errors or horizontal scroll at ${width}px`, async ({
    page,
  }, testInfo) => {
    const errors = await open(page, width);

    await page.getByRole("button", { name: "Submit a report" }).click();
    await expect(page.getByText("Saved on this device. It runs")).toBeVisible();
    await expect(newestJob(page).getByText(/of 6 pages sent/)).toBeVisible();
    await done(page);
    await expect(
      newestJob(page).getByText("Ada", { exact: true }),
    ).toBeVisible();
    await expect(
      receipt(page).getByText("Saved on this device at"),
    ).toBeVisible();
    await expect(receipt(page).getByText("Ran 1 time, now")).toBeVisible();
    await expect(
      receipt(page).getByText("Yes: the server confirmed it."),
    ).toBeVisible();
    await expect(requests(page, /Page \d sent: applied/)).toHaveCount(6);
    await expect(guide(page).getByText("Done", { exact: true })).toHaveCount(1);
    await expect(page.getByText("not available on the web")).toBeVisible();
    await expect(hasHorizontalScroll(page)).resolves.toBe(false);

    // Choosing the active crew again keeps its receipt. Nothing changes on screen,
    // so give the selection time to settle before checking the receipt is still there.
    await page.getByRole("radio", { name: "Ada", exact: true }).click();
    await page.waitForTimeout(300);
    await expect(receipt(page).getByText("Ran 1 time, now")).toBeVisible();

    // Choosing the other crew ends the session, and the receipt and the hint go with it.
    await page.getByRole("radio", { name: "Grace", exact: true }).click();
    await expect(receipt(page).getByText("Ran 1 time, now")).toHaveCount(0);
    await expect(page.getByText(/Grace is active/)).toBeVisible();

    if (width >= 1024) {
      const send = await page
        .getByRole("region", { name: "Send", exact: true })
        .boundingBox();

      const lab = await page
        .getByRole("region", { name: "Break it" })
        .boundingBox();

      expect(lab?.x).toBeGreaterThan((send?.x ?? 0) + (send?.width ?? 0) - 1);
    }

    expect(errors).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`dispatch-${width}.png`),
      fullPage: true,
    });
  });
}

test("every button is large enough to press and every control has a name", async ({
  page,
}) => {
  await open(page, 375);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(newestJob(page)).toBeVisible();

  for (const button of await page.getByRole("button").all()) {
    const box = await button.boundingBox();

    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    await expect(button).toHaveAccessibleName(/\S/);
  }

  await expect(page.getByRole("switch", { name: /Go offline/ })).toBeVisible();
});

for (const width of [320, 360, 375]) {
  test(`every control stays inside its card at ${width}px`, async ({
    page,
  }) => {
    await open(page, width);

    const escaped = await page.evaluate(() =>
      [...document.querySelectorAll('[role="region"]')].flatMap((region) => {
        const edge = region.getBoundingClientRect().right;

        return [
          ...region.querySelectorAll("button, [role=switch], [role=radio]"),
        ].flatMap((control) => {
          if (control.getBoundingClientRect().right <= edge) {
            return [];
          }

          return [control.textContent];
        });
      }),
    );

    expect(escaped).toEqual([]);
  });
}

test("a lost answer is retried and the server applies the photo exactly once", async ({
  page,
}) => {
  const errors = await open(page, 375);

  await flip(page, /Lose the answer/);
  await page.getByRole("button", { name: "Upload a photo" }).click();
  await expect(
    requests(page, /the server applied it, the answer was lost/),
  ).toHaveCount(1, { timeout: 15_000 });
  await expect(requests(page, /ignored as a duplicate/)).toHaveCount(1, {
    timeout: 30_000,
  });
  await done(page);
  await expect(
    receipt(page).getByText("Yes: the server confirmed it."),
  ).toBeVisible();
  // The first attempt was the application; the retry must never apply it a second time.
  await expect(requests(page, /sent: applied/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a rejected request is a permanent failure that says why", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Reject next request/);
  await page.getByRole("button", { name: "Upload a photo" }).click();
  await expect(
    newestJob(page).getByText(/Stopped: the server rejected it/),
  ).toBeVisible({ timeout: 15_000 });
  await expect(requests(page, /rejected \(422\)/)).toHaveCount(1);
  await expect(
    receipt(page).getByText("Not yet: no success answer has come back."),
  ).toBeVisible();
});

test("a rejection after a retry is still reported as a rejection", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Fail next request/);
  await flip(page, /Reject next request/);
  await page.getByRole("button", { name: "Upload a photo" }).click();
  await expect(
    newestJob(page).getByText(/Stopped: the server rejected it/),
  ).toBeVisible({ timeout: 15_000 });
  await expect(requests(page, /server busy \(503\)/)).toHaveCount(1);
  await expect(requests(page, /rejected \(422\)/)).toHaveCount(1);
});

test("one failed request is retried and the report still finishes", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Fail next request/);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(requests(page, /server busy \(503\)/)).toHaveCount(1, {
    timeout: 15_000,
  });
  await done(page);
  await expect(receipt(page).getByText("Ran 2 times, now")).toBeVisible();
  await expect(requests(page, /sent: applied/)).toHaveCount(6);
});

test("a device that is offline makes jobs wait, and they resume without a retry", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Go offline/);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(
    newestJob(page).getByText("Saved on this device. Waiting for its turn."),
  ).toBeVisible();
  await newestJob(page).getByRole("button", { name: "Explain" }).click();
  await expect(
    newestJob(page).getByText("Waiting for the network to be online."),
  ).toBeVisible();
  await expect(receipt(page).getByText("Ran 0 times, now")).toBeVisible();
  await expect(
    page.getByText("Nothing yet. Requests appear here as a job runs."),
  ).toBeVisible();

  await flip(page, /Go offline/);
  await done(page);
  await expect(requests(page, /server busy/)).toHaveCount(0);
  await expect(receipt(page).getByText("Ran 1 time, now")).toBeVisible();
});

test("a report runs long enough to reach the Break it controls before it ends", async ({
  page,
}) => {
  await open(page, 375);

  const submitted = Date.now();

  await page.getByRole("button", { name: "Submit a report" }).click();
  await done(page);
  expect(Date.now() - submitted).toBeGreaterThan(7_000);
});

test("a server that is down ends the job after its retries, with the reason", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await open(page, 375);
  await flip(page, /Server is down/);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(
    newestJob(page).getByText("Stopped: retries ran out."),
  ).toBeVisible({ timeout: 60_000 });
  await expect(requests(page, /Page 1: server busy \(503\)/)).toHaveCount(5);
});

test("killing the app mid-job resumes the report from its checkpoint without repeating a page", async ({
  page,
}) => {
  const errors = await open(page, 375);

  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(requests(page, /sent: applied/).first()).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Kill the app" }).click();
  await expect(page.getByText("App killed")).toBeVisible();

  // The restarted app restores its crew and picks the job up again.
  await expect(
    page.getByRole("button", { name: "Submit a report" }),
  ).toBeEnabled({ timeout: 10_000 });
  await done(page);
  await expect(requests(page, /sent: applied/)).toHaveCount(6);
  await expect(requests(page, /ignored as a duplicate/)).toHaveCount(0);

  // The report ran again after the restart: the receipt counts both runs, and the timeline says why.
  await expect(receipt(page).getByText(/Ran [2-9] times, now/)).toBeVisible();
  await expect(timeline(page).getByText(/App restarted/)).toBeVisible();
  await expect(guide(page).getByText("Done", { exact: true })).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("a switch and a crew radio respond to the Space key", async ({ page }) => {
  await open(page, 1280);

  const offline = page.getByRole("switch", { name: /Go offline/ });
  const grace = page.getByRole("radio", { name: "Grace", exact: true });

  await offline.focus();
  await page.keyboard.press("Space");
  await expect(offline).toBeChecked();
  await grace.focus();
  await page.keyboard.press("Space");
  await expect(grace).toBeChecked();
});

test("the buttons on each job say which job they act on", async ({ page }) => {
  await open(page, 375);
  await flip(page, /Go offline/);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await page.getByRole("button", { name: "Upload a photo" }).click();
  await expect(
    page.getByRole("button", { name: /^Explain (report|photo) [0-9a-f]{8}$/ }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: /^Cancel (report|photo) [0-9a-f]{8}$/ }),
  ).toHaveCount(2);
});

test("fast-forwarding past a running lease recovers the job and the server applies every page once", async ({
  page,
}) => {
  const errors = await open(page, 375);

  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(requests(page, /sent: applied/).first()).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Fast-forward 60 s" }).click();
  await expect(page.getByText(/The clock is 60 s ahead/)).toBeVisible();
  await expect(
    timeline(page).getByText("Clock moved forward 60 s"),
  ).toBeVisible();
  await done(page);

  // A replayed page is answered as a duplicate, never applied twice.
  await expect(requests(page, /sent: applied/)).toHaveCount(6);

  // The lease was recovered and the report ran again.
  await expect(receipt(page).getByText(/Ran [2-9] times, now/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("an offline job stays queued, and the glossary says queued jobs wait for the network", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Go offline/);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(
    newestJob(page).getByText("Queued", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "What do these states mean?" })
    .click();
  await expect(
    page.getByText(/waiting for a turn, the network or a retry/),
  ).toBeVisible();
  await expect(
    page.getByText("Put off by the task until a set time."),
  ).toBeVisible();
});

test("switching crews cancels the running job and says why", async ({
  page,
}) => {
  await open(page, 375);
  await page.getByRole("button", { name: "Submit a report" }).click();
  await expect(newestJob(page).getByText(/of 6 pages sent/)).toBeVisible();
  await page.getByRole("radio", { name: "Grace", exact: true }).click();
  await expect(
    newestJob(page).getByText("Cancelled: the crew session ended."),
  ).toBeVisible();
  await expect(newestJob(page).getByText("Ada", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Nothing yet. Submit a report or a photo"),
  ).toBeVisible();
});

test("resetting the lab switches every fault off, and the job list says when it hides jobs", async ({
  page,
}) => {
  await open(page, 375);
  await flip(page, /Server is down/);
  await flip(page, /Go offline/);
  await expect(page.getByRole("switch", { checked: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Reset the lab" }).click();
  await expect(page.getByRole("switch", { checked: true })).toHaveCount(0);

  await flip(page, /Go offline/);

  for (let photo = 0; photo < 8; photo += 1) {
    await page.getByRole("button", { name: "Upload a photo" }).click();
  }

  await expect(
    page.getByText("Showing 6 of 8 jobs, newest first."),
  ).toBeVisible();
});

test("the storage panel shows what the queue reported about itself", async ({
  page,
}) => {
  await open(page, 375);

  const storage = page.getByRole("region", { name: "How Shift delivers" });

  await expect(storage.getByText("Adapter", { exact: true })).toBeVisible();
  await expect(storage.getByText("Persistence", { exact: true })).toBeVisible();
  await expect(storage.getByText("ephemeral", { exact: true })).toBeVisible();
});
