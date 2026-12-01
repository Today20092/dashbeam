# DashBeam

## Agent skills

### Issue tracker

Issues live in GitHub Issues for Today20092/dashbeam (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Fork

This repo is a fork of `tonyantony300/dashbeam` (AGPL-3.0). Upstream's identity is still wired in: updater feed and signing key, release notes repo, `app.dashbeam.net` links, bundle IDs, icons. Point new URLs, feeds and IDs at this fork (`Today20092/dashbeam`). The rebrand and updater are tracked in GitHub issues. Two old-name internals are load-bearing: the ALPN `altsendme/control/1` (changing it breaks pairing with upstream devices) and the keychain service `alt-sendme` (changing it loses saved identities unless migrated).

## Docs

`.gitignore` ignores `docs/*` and re-includes folders one by one. A new `docs/` folder needs `!docs/<name>/` and `!docs/<name>/*.md` lines (a global `*.md` rule ignores Markdown too). Research notes go in `docs/research/` (see `docs/research/iroh-and-fork-publishing.md` for iroh usage, fork branding and store publishing).
