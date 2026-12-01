# Versioning and releases: how agent-heavy projects ship, and a scheme for DashBeam

Researched 2026-12-01 from each project's own repository, release list and docs. Tag lists and
dates come from `gh release list` / `gh api` on that day; they will drift.

## TL;DR

- Fast agent-heavy projects keep **SemVer-shaped versions** and absorb volume with **channels**,
  not with version tricks: a nightly/tip/preview build runs ahead of stable, and stable only
  ships what the faster channel already ran (t3code, Zed, Ghostty, ArtCraft, Codex).
- None of the projects studied uses release-please or changesets. They cut releases with a
  **script or dispatch that bumps the version and pushes a tag or a `release` branch**, and
  build release notes from PR titles or PR-body lines. Release-please fits DashBeam anyway,
  because commitlint already enforces Conventional Commits.
- Recommendation for DashBeam: SemVer `0.y.z` from **0.8.0**, release-please PR on `main` →
  tag `vX.Y.Z` → the existing tag-triggered `publish.yml` / `android-aab.yml`; stable updater
  feed at `releases/latest/download/latest.json` on this fork; Tauri's default Android
  versionCode; Play internal → (closed) → production; an opt-in desktop nightly later. Make
  macOS notarization and Windows signing **optional** in CI until launch.

## What the projects do

| Project | Scheme | Cadence (Nov 2026) | Channels | How a release is cut | Notes / changelog |
| --- | --- | --- | --- | --- | --- |
| ArtCraft apps (DesignCraft etc.) | SemVer `0.22.0`; nightly `0.22.0-nightly.YYYYMMDD.<run>.<attempt>.g<sha>` | Stable every few days to weeks per app; nightlies daily | stable, nightly | `cut_release.py` bumps on the newest green `main` commit, merges into a `release` branch, push builds a draft | GitHub auto-generated "What's Changed" from PR titles |
| t3code | SemVer `0.1.13`; nightly `0.1.14-nightly.YYYYMMDD.<n>` | ~130 releases in Nov; stable every 2–6 days | nightly, preview, stable | Scheduled nightly every 30 min if `main` changed; manual dispatch promotes the **latest nightly's commit** to stable | Generated from PR bodies and authors |
| OpenAI Codex CLI | SemVer `rust-v0.172.0`; `-alpha.N` prereleases | Stable roughly every 2–4 days; many alphas per day | alpha (npm `alpha` dist-tag), stable | Push an annotated tag `rust-vX.Y.Z` | Release notes = the tag's commit message |
| Claude Code | SemVer `2.1.333` (patch counter) | Several releases a week | stable on GitHub (no public prerelease tags) | Not public (repo has no release workflow) | Hand-written `CHANGELOG.md`, user-facing bullets |
| Zed | SemVer; preview tag `v1.31.0-pre`, stable `v1.30.2` | Weekly preview→stable train | nightly, preview, stable (+ dev) | Weekly bump: `main` → new `vX.Y.x` branch as preview; previous preview branch → stable; tag push builds | `Release Notes:` line in each PR body, collected weekly |
| Ghostty | SemVer `v1.4.0` | Stable every few months; tip on every `main` commit | tip, stable | `release-tag.yml` on tag or dispatch; tip rebuilt after CI on `main` | Hand-written notes on the website |
| Readest (Tauri 2: desktop + Android/iOS) | SemVer `0.12.26`; nightly `<base>-<YYYYMMDDHH>` | Stable every 1–3 weeks; nightly daily | nightly, stable | Publishing a GitHub release triggers the build | GitHub release body |
| Wealthfolio (Tauri 2: desktop + mobile) | SemVer `3.13.1` | Stable every ~1–2 weeks | stable | Push tag `v*` | GitHub release body |
| GitButler (Tauri 2, desktop) | SemVer `release/0.23.5` | Stable weekly-ish; nightly daily | nightly, release | Scheduled/dispatched workflow computes the next version from the live feed and bumps it | — |

### ArtCraft (storytold/*)

- Version lives in `Cargo.toml` `[workspace.package] version` (`0.22.0` in DesignCraft)
  ([Cargo.toml](https://github.com/storytold/designcraft/blob/main/Cargo.toml)).
- Stable releases come only from a `release` branch: DesignCraft's `release.yml` runs on
  `push: branches: [release]`, plus a nightly dry run on `main` that "finds release-only breakage
  before release day" ([release.yml](https://github.com/storytold/designcraft/blob/main/.github/workflows/release.yml)).
- Cutting is scripted across the suite: `scripts/cut_release.py` takes the newest `main` commit
  whose CI passed, commits the version bump there, merges it into `release` and pushes, opens an
  auto-merge PR to bring the bump back to `main`, and with `--publish` publishes the draft once
  every job passed. Default bump is the next minor. `release_train.py --all` runs it for many apps
  in parallel ([craft-common-actions README, "Cutting a release"](https://github.com/storytold/craft-common-actions/blob/main/README.md)).
- Nightlies are GitHub prereleases tagged
  `v0.22.0-nightly.20261201.46556283982.1.ga6b58c813537` (base version, date, run id, attempt,
  short SHA), with a machine-readable `NIGHTLY.json` and the body "Nightly build identity (not
  stable)" ([releases](https://github.com/storytold/designcraft/releases)). Nightly signing runs
  from a separate `nightly-signer` branch and is still "supervised manual go-live, not yet
  qualified" ([nightly-release-preparation.md](https://github.com/storytold/designcraft/blob/main/docs/nightly-release-preparation.md)).
- Stable notes are GitHub's generated "What's Changed" PR list (see the
  [v0.22.0 release](https://github.com/storytold/designcraft/releases/tag/v0.22.0)).
- Agent volume: `AGENTS.md` requires asking the operator before publishing, releasing or using a
  secret, and changes rules only by RFC
  ([AGENTS.md](https://github.com/storytold/designcraft/blob/main/AGENTS.md)). Shared CI lives in
  one reusable-workflow repo, so ~25 apps release the same way.

### t3code (pingdotgg/t3code)

- `release.yml` runs on tags (excluding `v*-nightly.*`), on a schedule `8,38 * * * *`, and on
  dispatch with a `channel` of `preview` / `stable` / `nightly`
  ([release.yml](https://github.com/pingdotgg/t3code/blob/main/.github/workflows/release.yml)).
- Scheduled runs publish a nightly only when `main` changed; a **manual stable release builds the
  commit of the latest published nightly**, "so stable only ever ships a build that nightly users
  have already run" (same file, `resolve_commit` job). A `PAUSE_NIGHTLY` variable stops the
  schedule.
- Preview releases must not carry updater metadata (the workflow refuses `*.yml`/blockmaps on
  preview), and the nightly feed is a pointer file `update-feed/nightly.json` on a fixed release
  ([check-nightly-release.cjs](https://github.com/pingdotgg/t3code/blob/main/.github/scripts/check-nightly-release.cjs)).
- Agent volume: external feature PRs are not accepted except from vouched contributors
  ([CONTRIBUTING.md](https://github.com/pingdotgg/t3code/blob/main/CONTRIBUTING.md)), plus
  `pr-size.yml`, `pr-limits.yml` and `pr-vouch.yml` workflows.

### OpenAI Codex CLI (openai/codex)

- Releases are cut by pushing an annotated tag `rust-vX.Y.Z`; the header of `rust-release.yml`
  documents exactly that ([rust-release.yml](https://github.com/openai/codex/blob/main/.github/workflows/rust-release.yml)).
- Release notes are generated "from tag commit message". npm publishing takes stable
  `X.Y.Z` as `latest` and `X.Y.Z-alpha.N` under the `alpha` dist-tag; anything else is not
  published (same file).
- Minor versions climb fast (stable `0.168.0` → `0.172.0` between Nov 13 and Nov 24, with
  `0.174.0-alpha.14` on Dec 1) — the project treats pre-1.0 minor as "a release", not as a
  compatibility signal ([releases](https://github.com/openai/codex/releases)).
- Unfinished features ship behind experimental feature toggles exposed in the TUI
  ([experimental_features.rs](https://github.com/openai/codex/blob/main/codex-rs/tui/src/experimental_features.rs)).

### Claude Code (anthropics/claude-code)

- Public repo holds a hand-written `CHANGELOG.md` with one section per version (`## 2.1.333`)
  of user-facing "Added/Fixed" bullets ([CHANGELOG.md](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md)).
- Versions advance by patch several times a week (`v2.1.326` on Nov 16 → `v2.1.333` on Nov 30)
  ([releases](https://github.com/anthropics/claude-code/releases)). The build pipeline is not in
  the public repo (its workflows are issue triage and moderation only).

### Zed (zed-industries/zed)

- Channels are nightly, preview and stable; the channel is a file,
  `crates/zed/RELEASE_CHANNEL` (`dev` on `main`), and `script/determine-release-channel` requires
  tag `vX.Y.Z` for stable and `vX.Y.Z-pre` for preview
  ([determine-release-channel](https://github.com/zed-industries/zed/blob/main/script/determine-release-channel)).
- `bump_zed_version.yml` is the weekly train: new preview branch `vMAJOR.MINOR.x` from `main`,
  the previous preview branch promoted to stable, `main` bumped to the next minor
  ([bump_zed_version.yml](https://github.com/zed-industries/zed/blob/main/.github/workflows/bump_zed_version.yml)).
  Nightly builds twice a day (`cron: 0 2,14 * * *`,
  [release_nightly.yml](https://github.com/zed-industries/zed/blob/main/.github/workflows/release_nightly.yml)).
- Notes: every PR carries a `Release Notes:` line (or `N/A`); "On Wednesdays, we collect the
  `Release Notes` lines from pull requests landing in preview"
  ([release-notes.md](https://github.com/zed-industries/zed/blob/main/docs/src/development/release-notes.md)).
- Feature flags are on for staff by default and can be enabled for all
  ([feature_flags.rs](https://github.com/zed-industries/zed/blob/main/crates/feature_flags/src/feature_flags.rs)).

### Ghostty (ghostty-org/ghostty)

- SemVer stable tags (`v1.3.0` Mar 9, `v1.3.1` Mar 13, `v1.4.0` Oct 27, 2026; tag commit dates).
- The "tip" channel is a signed, notarized build of the latest `main` commit, delivered through
  the normal macOS auto-updater; users opt in with `auto-update-channel = tip`, and switching back
  to stable only takes effect at the next stable release
  ([Prerelease Builds](https://ghostty.org/docs/install/pre)). `release-tip.yml` runs after CI
  on `main` and skips when nothing that reaches the artifact changed
  ([release-tip.yml](https://github.com/ghostty-org/ghostty/blob/main/.github/workflows/release-tip.yml)).
- Agent volume: a strict AI usage policy and a vouch system for first-time contributors
  ([CONTRIBUTING.md](https://github.com/ghostty-org/ghostty/blob/main/CONTRIBUTING.md)).

### Tauri apps with the Tauri updater

- **Readest** (desktop + Android + iOS): stable builds start when a GitHub release is published
  (`release: types: [published]`) and use `tauri-action`; the updater lists two endpoints, its
  own CDN and `github.com/readest/readest/releases/latest/download/latest.json`
  ([release.yml](https://github.com/readest/readest/blob/main/.github/workflows/release.yml),
  [tauri.conf.json](https://github.com/readest/readest/blob/main/apps/readest-app/src-tauri/tauri.conf.json)).
  Nightly stamps `<base>-<YYYYMMDDHH>`, publishes to R2 only (no GitHub release) and assembles
  `nightly/latest.json` from per-platform fragments so one failing leg can't clobber it
  ([nightly.yml](https://github.com/readest/readest/blob/main/.github/workflows/nightly.yml)).
  The app's nightly mode reads both manifests and takes the newest
  ([updater.ts](https://github.com/readest/readest/blob/main/apps/readest-app/src/helpers/updater.ts)).
  Android `versionCode` comes from Tauri's generated `tauri.properties`
  ([build.gradle.kts](https://github.com/readest/readest/blob/main/apps/readest-app/src-tauri/gen/android/app/build.gradle.kts)).
- **Wealthfolio** (desktop + mobile): tag `v*` releases; manual dispatch "build, sign, notarize,
  and test without publishing"; mobile builds are a separate dispatch workflow
  ([release.yml](https://github.com/afadil/wealthfolio/blob/main/.github/workflows/release.yml),
  [build-mobile.yml](https://github.com/afadil/wealthfolio/blob/main/.github/workflows/build-mobile.yml)).
- **GitButler** (desktop): nightly is a **separate app** (`productName: "GitButler Nightly"`,
  `identifier: com.gitbutler.app.nightly`) with its own updater endpoint, selected by a config
  overlay `tauri.conf.nightly.json`; the publish workflow computes the next version from the live
  channel feed
  ([tauri.conf.nightly.json](https://github.com/gitbutlerapp/gitbutler/blob/master/crates/gitbutler-tauri/tauri.conf.nightly.json),
  [publish.yaml](https://github.com/gitbutlerapp/gitbutler/blob/master/.github/workflows/publish.yaml)).

### Patterns for many large agent-made changes landing fast

1. **A faster channel in front of stable** (t3code nightly, Zed preview, Ghostty tip, ArtCraft
   nightly). Stable promotes a commit the fast channel already ran (t3code) or a week-old branch
   (Zed).
2. **Release from a known-green commit**, not from whatever `main` is (ArtCraft's newest-green
   rule; t3code's latest-nightly rule).
3. **Feature flags / experimental toggles** for unfinished work (Zed staff flags, Codex
   experimental features).
4. **Contribution gates** rather than release gates: vouching, PR size/limit bots (t3code,
   Ghostty), RFC-only rule changes (ArtCraft).
5. **Release dry runs** on a schedule so release-only breakage surfaces before release day
   (ArtCraft nightly `release.yml` dry run; Wealthfolio's no-publish dispatch).

## Platform constraints that shape the scheme

- **Updater feed.** The static `latest.json` needs `version` and, per platform, `url` and
  `signature`; Tauri validates the whole file before checking the version
  ([Tauri updater](https://v2.tauri.app/plugin/updater/)). `bundle.createUpdaterArtifacts: true`
  produces the signed artifacts; `TAURI_SIGNING_PRIVATE_KEY` (+ `_PASSWORD`) must be environment
  variables — `.env` files don't work (same page). The plugin supports Windows, Linux and macOS;
  Android and iOS update through their stores (support table on the same page).
- **GitHub "latest".** `releases/latest` resolves to "the most recent non-prerelease, non-draft
  release" ([GitHub REST: releases](https://docs.github.com/en/rest/releases/releases)), so a
  stable feed at `releases/latest/download/latest.json` ignores nightlies and drafts by design
  ([linking to releases](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases)).
- **Android versionCode.** Tauri derives it as `major*1000000 + minor*1000 + patch` unless
  `bundle.android.versionCode` overrides it
  ([Tauri: Google Play](https://v2.tauri.app/distribute/google-play/)). Play's maximum is
  2100000000 ([Android versioning](https://developer.android.com/studio/publish/versioning)).
  The formula ignores prerelease suffixes, so `0.8.0-rc.1` and `0.8.0` get the same code.
- **Windows MSI version.** The MSI version is `major.minor.patch.build` with major and minor ≤ 255
  and the rest ≤ 65535, derived from `version` unless `bundle.windows.wix.version` is set
  ([Tauri config: WixConfig.version](https://v2.tauri.app/reference/config/)). Keep `minor` well
  under 255 and give nightlies an explicit numeric MSI version or skip the MSI for them.
- **Play tracks.** Internal testing reaches up to 100 testers and can start before app setup is
  complete ([Set up a test](https://support.google.com/googleplay/android-developer/answer/9845334)).
  Personal developer accounts created after 2023-11-13 must run a **closed test with at least 12
  testers opted in for 14 continuous days** before Production unlocks
  ([Testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465)).
- **Signing.** Windows signing isn't required to run, but users see SmartScreen warnings, and
  Windows 11 Smart App Control blocks unknown unsigned apps; since 2024 EV certificates no longer
  grant instant SmartScreen reputation
  ([Tauri: Windows signing](https://v2.tauri.app/distribute/sign/windows/)). On macOS an ad-hoc
  signature (`-`) lets Apple Silicon run the app, but users still have to allow it in Privacy &
  Security ([Tauri: macOS signing](https://v2.tauri.app/distribute/sign/macos/)).
- **release-please.** Pre-1.0 options: `bump-minor-pre-major` (a breaking change bumps minor while
  < 1.0.0) and `bump-patch-for-minor-pre-major` (`feat` bumps patch). `draft: true` creates draft
  releases, and `force-tag-creation: true` creates the tag immediately because GitHub doesn't tag
  drafts until they're published
  ([manifest-releaser.md](https://github.com/googleapis/release-please/blob/main/docs/manifest-releaser.md)).
  JSON files such as `tauri.conf.json` are bumped through `extra-files` with a `jsonpath`
  ([customizing.md](https://github.com/googleapis/release-please/blob/main/docs/customizing.md)).
  Tags and releases created with the repo's `GITHUB_TOKEN` **do not trigger other workflows**,
  so a tag-triggered `publish.yml` needs release-please to run with a PAT or GitHub App token
  ([release-please-action README](https://github.com/googleapis/release-please-action)).

## Where DashBeam stands today

- Version `0.7.2` in `package.json` is the source; `scripts/sync-version.js` copies it into
  `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `README.md`; `scripts/release.js`
  bumps locally.
- `publish.yml` runs on tag `v*.*.*`, creates or reuses a **draft** release, writes notes with
  `scripts/generate-release-notes.js`, and builds with `tauri-action` (`uploadUpdaterJson: true`,
  `releaseDraft: true`). `android-aab.yml` builds the AAB on the same tag and prints the
  versionCode; upload to Play is manual. `publish-winget.yml` fires on non-draft, non-prerelease
  releases.
- Still upstream identity: updater endpoint
  `github.com/tonyantony300/dashbeam/releases/latest/download/latest.json` and upstream
  `pubkey` in `tauri.conf.json`; `APPLE_SIGNING_IDENTITY` is upstream's Developer ID; the
  macOS job **fails** when the notarization secrets are missing ("Validate notarization
  requirements" step); `commitlint.config.*` `helpUrl` points upstream.

## Recommended scheme for DashBeam

### Policy (project-versioning)

- **Compatibility surface:** pairing and transfer with other DashBeam/upstream devices (ALPN
  `altsendme/control/1`), saved identities (keychain service `alt-sendme`), saved settings,
  paired-device lists and history, received-file layout, and update continuity (installed
  builds must keep finding and verifying updates).
- **Scheme:** SemVer 2.0.0, staying `0.y.z` until the owner accepts the contract at public
  launch. Pre-1.0 convention: `feat` → minor, `fix`/`perf` → patch, breaking change → minor with
  a `BREAKING` note and migration steps (release-please `bump-minor-pre-major: true`). Start at
  **0.8.0** (first release from this fork). At the cadence of the projects above, minor will climb
  quickly; that is fine (Codex is at 0.172) as long as it stays under the MSI cap of 255.
- **Readiness labels:** stable releases carry no suffix; use `-rc.N` only for a candidate you
  want testers to run before it becomes stable. Don't add alpha/beta stages by default.
- **Version source:** `package.json` stays authoritative; `sync-version.js` fans it out.

### Channels

1. **Stable** (now): GitHub release `vX.Y.Z`, feed
   `https://github.com/Today20092/dashbeam/releases/latest/download/latest.json`, Play
   production, winget, web app deploy.
2. **Play internal** (now): every stable candidate AAB goes to internal testing first.
3. **Desktop nightly** (later, when change volume makes stable risky): GitButler-style separate
   app — a `tauri.conf.nightly.json` overlay with its own `identifier`/`productName` and the
   endpoint `releases/download/nightly/latest.json` on a rolling `nightly` prerelease, version
   `X.Y.(Z+1)-nightly.YYYYMMDD` (NSIS/AppImage/macOS only, no MSI). A separate identifier avoids
   the downgrade problem Ghostty documents when users leave tip. Note the keychain service is
   hard-coded `alt-sendme`, so nightly and stable would share the saved device identity on one
   machine unless the service name is made channel-specific.

### How a release is cut

1. Add `release-please` (manifest mode, `release-type: node`) on `main` with
   `bump-minor-pre-major: true`, `draft: true`, `force-tag-creation: true`, `extra-files` for
   `src-tauri/tauri.conf.json` (`$.version`), `src-tauri/Cargo.toml` (or keep running
   `sync-version` in the release PR), and `.release-please-manifest.json` = `{".": "0.7.2"}` with
   `release-as: 0.8.0` for the first PR. Run it with a GitHub App token so its tag starts
   `publish.yml`.
2. Agents keep merging Conventional Commit PRs; release-please keeps one release PR open with the
   bump and `CHANGELOG.md`. A human merges it when `main` is green and has been tried.
3. The merge creates tag `v0.8.0` and a draft release. `publish.yml` (which already reuses an
   existing draft for the tag) and `android-aab.yml` build and attach artifacts and `latest.json`.
4. A human checks the draft (assets present, `latest.json` covers every desktop platform),
   uploads the AAB to Play internal, then publishes the GitHub release. Publishing is what moves
   `releases/latest` and fires winget, so installed apps never see a feed whose assets aren't
   uploaded yet.
5. After internal testing, release the same versionCode to production (closed test first if the
   Play account is a post-2023 personal account).

Changelog: `CHANGELOG.md` from release-please, sectioned by commit type; hide `chore`, `ci`,
`build`, `test`. Keep `generate-release-notes.js` only if its output is better for the release
body; otherwise drop it so there is one notes source. Agents should write user-facing PR titles
(they become the changelog lines), as Zed asks for its `Release Notes:` line.

Scheduled **release dry run** (ArtCraft pattern): run `publish.yml`'s build matrix weekly on
`main` without creating a release, so a broken bundler shows up before release day.

### Updater feed and keys

- Generate a **new** updater key pair for the fork (`tauri signer generate`), put the private key
  and password in `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets, and
  put the public key and the fork's endpoint in `tauri.conf.json`. Back the private key up
  offline: losing it strands every installed build.
- Consequence: builds signed with upstream's key won't accept fork updates, and vice versa.
  Existing upstream installs stay on upstream's feed; that's correct for a fork.

### Android versionCode

Keep Tauri's default `major*1000000 + minor*1000 + patch` (0.8.0 → 8000, above 0.7.2's 7002).
It's monotonic with SemVer, needs no state, and stays far below Play's cap. Because prerelease
suffixes don't change it, upload only one AAB per version: if internal testing finds a bug, ship
`0.8.1`, not `0.8.0-rc.2`. Switch to an explicit `bundle.android.versionCode` only if Play ever
needs several builds of one version.

### Before paying for Apple notarization and Windows signing

- Make signing **optional** in `publish.yml`: skip certificate import and notarization when the
  secrets are absent instead of failing, and remove the hard-coded upstream
  `APPLE_SIGNING_IDENTITY` (use a secret, or `-` for ad-hoc signing).
- Ship macOS ad-hoc-signed and Windows unsigned, and say so on the download page with the exact
  steps (Privacy & Security → Open Anyway; SmartScreen → More info → Run anyway). Warn that
  Windows 11 Smart App Control blocks unsigned apps outright.
- Keep winget/Homebrew-style distribution off until signing exists, since those users can't see
  the instructions. Keep updater signatures on regardless: they protect updates independently of
  OS code signing.
- At launch: buy the Apple Developer membership and a Windows OV certificate (or a cloud signing
  service), add the secrets, and the same workflow starts signing. SmartScreen reputation builds
  over signed releases, so start signing a few releases before you announce.

### Order of work

1. Fork identity in release config: updater endpoint + new key, signing identity, commitlint
   `helpUrl`, optional signing steps.
2. release-please + `CHANGELOG.md`, first release PR as 0.8.0; App token.
3. Publish 0.8.0 to GitHub (draft → publish) and Play internal; start the closed test if needed.
4. Weekly release dry run.
5. Desktop nightly channel when stable starts breaking under change volume.

Not verified here: how Play Console promotes a bundle from internal to production in the current
UI (the help page fetched didn't describe it), and whether release-please's `draft` +
`force-tag-creation` tag push fires `on: push: tags` when created with an App token (expected
from GitHub's trigger rules, but untested).
