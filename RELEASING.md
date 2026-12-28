# Releasing the packages

All packages share one version line. Each has its own GitHub release tag, and one publish workflow serves them all. Pushes and verification runs publish nothing.

The release tag is the package name without its scope, `<name>-v<version>`: `shift-v0.1.0` for `@priemskiyyy/shift`, `shift-react-v0.1.0` for `@priemskiyyy/shift-react`, `shift-expo-sqlite-v0.1.0` for `@priemskiyyy/shift-expo-sqlite`. A version with a hyphen, such as `0.1.0-rc.1`, is a prerelease.

When a GitHub release is published, `.github/workflows/publish.yml`:

1. Checks that the tagged commit is on `main`, then runs `scripts/verify-release.mjs` with the tag. It resolves the package, requires the tag's version to match `package.json`, and requires a dated `CHANGELOG.md` entry that is not in the future. The GitHub prerelease flag must match whether the version has a hyphen. A stable version also needs all ten native device records verified.
2. Runs the package tests, format check, package verification, documentation build and example tests.
3. In the `npm` environment, with GitHub's short-lived OIDC identity and no stored token, checks that every Shift package it peers on is already on the registry, checks the tarball's checksum and publishes it with provenance. Prereleases use the `next` dist-tag and stable releases use `latest`. The tarball is the one the verification job packed and checked, not a rebuild.

Publish `@priemskiyyy/shift` first, then `@priemskiyyy/shift-sqlite`, then the two SQLite adapters and the other packages. The workflow refuses a package whose Shift peers are not published, so `shift-sqlite` goes before `shift-expo-sqlite` and `shift-op-sqlite`, which peer on it.

## Prepare a release

1. Update the package versions and their entries in `CHANGELOG.md` together. An entry's heading is `## @priemskiyyy/<name> <version> - <date>`, and `verify:release` parses it literally. `Unreleased` is accepted in a branch and blocks publishing, so date the entries as `YYYY-MM-DD`.
2. Run `pnpm check:release`. It runs `pnpm check`, the packed-consumer tests, the Expo bundle, the documentation build, the documentation rules and snippet compilation, the release metadata check and the mutation tests, and it needs no credentials and no device. Run `pnpm test:examples` as well, which CI runs separately.
3. Merge into `main` and check GitHub Actions on that revision.
4. Create a GitHub release with the package's tag, in publishing order. Mark prerelease versions as prereleases.
5. Approve the publish job in the GitHub `npm` environment once its verification jobs pass.

Do not reuse a published version. Prepare a new patch version and changelog entry for a release fix.

## Device evidence gate

`compatibility.json` lists ten native records. Nine are `verified`, and the natural wake on iOS is `not-run`. They are iOS cold start, expiration and natural wake, Android cold start, process death and natural wake, owner isolation on a device, the SQLite engine that expo-sqlite loads, the SQLite engine that op-sqlite loads, and a restored installation binding. The publish workflow refuses a stable version until each record is `verified` with an `artifact`, `device`, `os` and `date`. See [verification](docs/verification.md) for what each one must show.

Check the gate locally before tagging:

```sh
RELEASE_TAG=shift-v0.1.0 pnpm verify:release
```

Without `RELEASE_TAG`, the command checks every package's release metadata and reports how many records are missing, without failing. A prerelease is not held back by the gate and can be published to the `next` tag while the device work is pending. Say in its release notes what was and was not run on a device.

## First publication of a new package

The first version of a new package is published by hand, because the package must exist before its trusted publisher can be registered. A hand publish skips every gate in the workflow, so make that first version a prerelease such as `0.1.0-rc.0`, never the stable version the device evidence gates: once `0.1.0` is on the registry under any tag it cannot be published again. Check it first with `RELEASE_TAG=shift-v0.1.0-rc.0 RELEASE_PRERELEASE=true pnpm verify:release`, and run `npm view <package> dist-tags` afterwards to see which tags the registry gave it. `pnpm test:package` stages each verified tarball under `.artifacts/release/<name>/` with a `SHA256SUMS` file. Publish from there, then register the workflow:

```sh
npm login
cd .artifacts/release/shift-op-sqlite
shasum -a 256 -c SHA256SUMS
npm publish ./*.tgz --access public --tag next
npm trust github @priemskiyyy/shift-op-sqlite --file publish.yml --repository priemskiyyy/shift --environment npm --allow-publish
npm access set mfa=publish @priemskiyyy/shift-op-sqlite
```

Use `--tag latest` for a stable first version, and apply the device evidence gate to it first with `RELEASE_TAG` as above. `npm trust` needs npm 11.15 or later. Do not create a GitHub release for the version you published by hand. Every later version goes through the workflow. Trusted publishing needs no npm token in the repository.

## Before the first release

Do these once, in order.

1. Make the repository public. npm refuses `--provenance` from a private repository, so the publish job fails there.
2. Enable private vulnerability reporting in the repository's security settings, which `SECURITY.md` points reporters to.
3. Run every workflow once from a branch, using **Run workflow** where the workflow allows it. The publish workflow cannot be run that way, so the artifact hand-off to the publish job and the pinned npm version are first exercised by the first workflow release.
4. Create the `npm` environment in the repository settings with a required reviewer. Without one, GitHub creates it on first use with no reviewer, and the trusted publisher trusts it.
5. Publish each package's first version by hand, in publishing order, and register its trusted publisher, as above. Update the local npm first: `npm trust --allow-publish` needs npm 11.15 or later.

## When a release goes wrong

- A bad version is live. Do not unpublish it, because that breaks everyone who installed it. Publish a fixed patch version and deprecate the bad one with a message that names the fix: `npm deprecate "@priemskiyyy/shift@0.1.0" "Broken enqueue recovery. Use 0.1.1."`.
- `latest` points at a bad version. Move it back while the fix is prepared: `npm dist-tag add @priemskiyyy/shift@0.1.0 latest`.
- Some packages published and others did not. Each package is its own release, so finish in the order above.
- A credential or trusted publisher is suspect. Remove the trusted publisher on npmjs.com, rotate the maintainer's credentials, and register it again after the cause is fixed.
