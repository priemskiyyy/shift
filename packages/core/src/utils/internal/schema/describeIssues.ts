import type { z } from "zod";

import { REPORTED_PATHS } from "src/utils/constants/limits";
import { limitText } from "src/utils/internal/schema/limitText";

type Issue = z.ZodError["issues"][number];

const depth = (issues: Issue[]) =>
  Math.max(0, ...issues.map((issue) => issue.path.length));

const describeIssue = (issue: Issue, path: string): string[] => {
  if (issue.code === "invalid_union") {
    // Report the branch that got furthest: it is the one the caller meant.
    const branches = issue.errors;
    let best = branches[0] ?? [];

    for (const branch of branches) {
      if (depth(branch) > depth(best)) {
        best = branch;
      }
    }

    return describeIssues(best, path);
  }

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
export const describeIssues = (issues: Issue[], prefix = ""): string[] => {
  const described: string[] = [];

  for (const issue of issues) {
    const segments = issue.path.map((segment) => segment.toString());
    const path = [prefix, ...segments].filter((part) => part !== "").join(".");

    described.push(...describeIssue(issue, limitText(path)));

    if (described.length >= REPORTED_PATHS) {
      break;
    }
  }

  return described.slice(0, REPORTED_PATHS);
};
