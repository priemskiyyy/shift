import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Checks the documentation's own rules: every page has a frontmatter
// description and one h1 and is reachable from the sidebar. Every public
// markdown file links only to files and headings that exist, and none contains
// an em dash.

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");
const config = read("docs/.vitepress/config.ts");

const SKIPPED = new Set([
  "node_modules",
  "dist",
  ".vitepress",
  ".artifacts",
  "tasks",
]);

const listMarkdown = (directory) =>
  readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        return SKIPPED.has(entry.name) ? [] : listMarkdown(relative);
      }

      return entry.name.endsWith(".md") ? [relative] : [];
    },
  );

const stripCode = (text) => text.replace(/^```[\s\S]*?^```/gm, "");

const slugify = (heading) =>
  heading
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

const headingsOf = (text) =>
  [...stripCode(text).matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) =>
    slugify(match[1]),
  );

const pages = listMarkdown("docs");

const publicFiles = [
  ...pages,
  "README.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "SUPPORT.md",
  "RELEASING.md",
  "SECURITY.md",
  ...listMarkdown("packages").filter((file) => file.endsWith("README.md")),
  ...listMarkdown("examples"),
];

for (const file of publicFiles) {
  assert.ok(!read(file).includes("\u2014"), `${file} contains an em dash.`);
}

for (const file of pages) {
  const text = read(file);
  const page = path.relative("docs", file).replace(/\.md$/, "");

  assert.match(
    text,
    /^---\ndescription: ".+"\n---\n/,
    `${file} needs a frontmatter description.`,
  );
  assert.equal(
    [...stripCode(text).matchAll(/^# .+$/gm)].length,
    1,
    `${file} needs exactly one h1.`,
  );

  const link = page === "index" ? '"/"' : `"/${page}"`;

  assert.ok(
    config.includes(`link: ${link}`),
    `${file} is not reachable from the sidebar.`,
  );
}

for (const file of publicFiles) {
  for (const match of stripCode(read(file)).matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1];

    if (/^(https?:|mailto:)/.test(target)) {
      continue;
    }

    const [pathname, anchor] = target.split("#");

    const resolved =
      pathname === "" ? file : path.join(path.dirname(file), pathname);

    assert.ok(
      existsSync(path.join(root, resolved)),
      `${file} links to missing ${target}.`,
    );

    if (anchor !== undefined && resolved.endsWith(".md")) {
      assert.ok(
        headingsOf(read(resolved)).includes(anchor),
        `${file} links to a missing heading in ${target}.`,
      );
    }
  }
}

console.log(
  `${pages.length} pages and ${publicFiles.length} public files follow the documentation rules.`,
);
