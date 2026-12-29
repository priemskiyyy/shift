import type { z } from "zod";

import { REPORTED_PATHS } from "src/utils/constants/limits";
import { limitText } from "src/utils/internal/schema/limitText";

type Issue = z.ZodError["issues"][number];

const describeIssue = (issue: Issue, path: string): string[] => {
  if (issue.code === "unrecognized_keys") {
    return [`${path || "the root"} (unknown ${issue.keys.join(", ")})`];
  }

  // A value that fails as a whole needs no location: the message already names it.
  if (path === "") {
    return [];
  }

  return [path];
};

/** Where a validation failed, never what the value was: a path and an unknown key name are field names, not data. */
export const describeIssues = (issues: Issue[]): string[] => {
  const described: string[] = [];

  for (const issue of issues) {
    const path = issue.path.map((segment) => segment.toString()).join(".");

    described.push(...describeIssue(issue, limitText(path)));

    if (described.length >= REPORTED_PATHS) {
      break;
    }
  }

  return described.slice(0, REPORTED_PATHS);
};
