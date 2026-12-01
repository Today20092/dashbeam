# Who owns the AGPL code: App Store consent and rewrite scope

Date: 2026-12-01. Measured on `feat/new-ui` at `a49a3a5`. This is fact-finding, not legal
advice. It follows up on `iroh-and-fork-publishing.md` Part 3.2. That section found that the
App Store needs an AGPL §7 additional permission, or a second license, from every copyright
holder whose code ships in the app, or else a rewrite of their code.

## Answer

- **No n0 code survives in the app's source.** Blame finds 0 lines by Rüdiger Klaehn,
  dignifiedquire, Kasey, Asmir or b5. sendme, iroh and iroh-blobs are `MIT OR Apache-2.0`,
  so they need no consent anyway.
- **tony (Tony Antony) owns 53% of the surviving source lines** (36,008 of 67,728). Ayoub owns 19%.
- **20 other contributors own 18,676 lines (28%).** After you remove lines copied from the
  shadcn/animate-ui registries, tests, workflows and code for other platforms, about
  **7,700 lines from 17 people** likely ship in an iOS build. Three people hold two-thirds of
  that: Walnut/Nagasaki (1,855), blackmouse572 (2,257) and Eric Groom (1,050, all iOS Swift).
- **No CLA and no DCO.** Every contributor keeps their copyright.

## 1. Upstream licenses

| Component | License | Source |
| --- | --- | --- |
| n0 `sendme` | `Apache-2.0 OR MIT` | `Cargo.toml` `license = "Apache-2.0 OR MIT"`; root has `LICENSE-APACHE` and `LICENSE-MIT` (`gh api repos/n0-computer/sendme/contents`). GitHub detects Apache-2.0. |
| `iroh` 1.3.0 | `MIT OR Apache-2.0` | `~/.cargo/registry/src/*/iroh-1.3.0/Cargo.toml`; version from `src-tauri/Cargo.lock` |
| `iroh-blobs` 0.104.1 | `MIT OR Apache-2.0` | `~/.cargo/registry/src/*/iroh-blobs-0.104.1/Cargo.toml` |
| This repo before 2025-10-30 | `Apache-2.0 OR MIT` | `96bc21e~1:Cargo.toml:8` and `src-tauri/Cargo.toml:6`. `LICENSE-APACHE` and `LICENSE-MIT` were added in `0b10d03` (Klaehn, 2023-12-12) |
| This repo from 2025-10-30 | `AGPL-3.0-only` | `96bc21e` (tony) added `LICENSE` and deleted `LICENSE-APACHE` and `LICENSE-MIT`. `124dab1` came later the same day. Crates: `engine/{native,protocol,wasm-io}/Cargo.toml:6`, `src-tauri/Cargo.toml:6` |

One correction to the brief: tony's code from before the AGPL switch was not unlicensed. From
his first commit (2025-10-17) until 2025-10-30, the repo carried Apache/MIT license files and
`license = "Apache-2.0 OR MIT"`, so those lines were arguably contributed under those
licenses. Only 1,390 of tony's lines date from that period, so this changes little.

## 2. Method

- `git blame -w -M -C --line-porcelain a49a3a5` on every tracked `*.rs, *.ts, *.tsx, *.js,
  *.mjs, *.cjs, *.kt, *.swift, *.css, *.sh` file and on `.github/workflows/*.yml`.
  That's 460 files and 67,728 lines.
- **Excluded:** `src-tauri/gen/`, `frontend/src/wasm/pkg/` (wasm-bindgen output), `*.d.ts`,
  `*.gen.*`, locale directories, and anything vendored or generated. Lockfiles, JSON locales,
  assets and icons are excluded by extension.
- **Pre/post split:** author time compared with `96bc21e` (1761764152, 2025-10-30 00:25:52 +0530).
- **Aliases:** identities are merged when they share an email, a GitHub noreply login or a
  normalized name (ü→ue). Five manual merges cover pairs with no shared field:
  - Ayoub's noreply login and his email
  - both of Kasey's emails
  - Maximilian Schwärzler's two emails
  - blackmouse572's noreply login and email
  - one-more-stool's two emails
- **Bots:** no bot authors appear in `git shortlog -sne`, and none survive in blame.
- The script is in the session scratchpad, not the repo. It asserts that per-author totals
  add up to the line count.

## 3. Surviving lines by author

Share = share of all 67,728 lines. "Post" = lines written on or after 2025-10-30.

| Group | Author (aliases) | Lines | Post-AGPL | Share |
| --- | --- | ---: | ---: | ---: |
| User | Ayoub Abedrabbo (3 emails + `Today20092`) | 13,044 | 13,044 | 19.3% |
| Upstream author | tony / tony antony | 36,008 | 34,618 | 53.2% |
| n0 contributors | Ruediger/Rüdiger Klaehn, dignifiedquire/Friedel Ziegelmayer, Kasey/ramfox, Asmir Avdicevic, b5/Brendan O'Brien | 0 | 0 | 0% |
| Bots | none | 0 | 0 | 0% |
| Other contributors | 20 people (below) | 18,676 | 18,676 | 27.6% |
| **Total** | | **67,728** | **66,338** | 100% |

### Other contributors

Column notes:

- **UI kit**: lines in `frontend/src/components/{ui,animate-ui}/`. `components.json` pulls
  these files from the shadcn, `@animate-ui`, `@coss` and `@cnippet` registries, so much of
  this is likely third-party code under a permissive license rather than the committer's
  own work. I didn't check how much is verbatim.
- **iOS-relevant**: excludes UI-kit lines, tests, workflows, Android/Kotlin, Linux, Windows
  and macOS-only files, the tray, infra, scripts and examples. It's a path heuristic, not a
  `cfg` analysis.

| Contributor (aliases) | Lines | UI kit | Tests | iOS-relevant | Main files |
| --- | ---: | ---: | ---: | ---: | --- |
| blackmouse572 (Nguyen Tuan Ngoc) | 7,816 | 5,559 | 0 | 2,257 | `animate-ui/.../highlight.tsx` 636, `ui/sidebar.tsx` 493, `ui/combobox.tsx` 424, `index.css` 303 |
| Walnut / Nagasaki | 2,615 | 1 | 0 | 1,855 | `src-tauri/src/commands.rs` 307, `platform/video_thumbnail/{macos,linux}.rs` 578, `hooks/useReceiver.ts` 205, `engine/protocol/src/receive.rs` 180 |
| Noordeen / Noordeen M | 1,812 | 0 | 1,541 | 226 | `engine/tests/*` (pairing, cleanup), `wasm/wasm-bridge-{stub,parity}.ts` |
| Enoch Klu (2 emails) | 1,691 | 1,191 | 0 | 348 | `ui/sidebar.tsx` 244, `hooks/useReceiver.ts` 162, `ui/toast.tsx`, `hooks/useDragDrop.ts` |
| Alex V. (Retengart) | 1,079 | 111 | 249 | 670 | `engine/protocol/src/relay.rs` 250, `settings/relay/relay-settings.tsx` 78, `engine/native/src/{export,import}.rs` 130 |
| Eric Groom | 1,050 | 0 | 0 | 1,050 | iOS Swift: `tauri-plugin-native-utils/ios/Sources/NativeUtilsPlugin+{Send,Share,Open}.swift`, `src-tauri/ios/ShareExtension/ShareInbox.swift` |
| Ruben Serrano Izquierdo | 994 | 7 | 12 | 601 | Android `NativeUtils.kt` 201, `CopyUtils.kt` 169; `FileCopyProgressDialog.tsx` 106, `native-utils/src/{mobile,desktop}.rs` 136 |
| Maximilian Schwärzler (3 ids) | 673 | 0 | 0 | 89 | `platform/linux/nautilus.rs` 540, `publish-winget.yml` 43 |
| Ananthakrishnan / Anantha | 352 | 0 | 0 | 285 | `engine/protocol/src/tls_config.rs` 237, `platform/windows/window.rs` 65 |
| DoggySmooth | 134 | 0 | 0 | 101 | `lib/utils.ts` 71, `tls_config.rs` 12 |
| Avazbek Olimov | 108 | 0 | 0 | 108 | `lib/systemNotification.ts` 59, `lib/openExternalUrl.ts` 23 |
| Arane Aimer / lordaimer | 90 | 0 | 0 | 33 | `src-tauri/src/tray.rs` 54, `lib.rs` 16 |
| Manasay Joseph | 88 | 0 | 0 | 18 | `platform/windows/context_menu.rs` 69 |
| snowyukitty | 72 | 0 | 0 | 0 | `.github/workflows/publish.yml` |
| JrInventor05Next | 63 | 0 | 0 | 63 | `commands.rs`, `lib/pairing-api.ts`, `node.rs`, `device_identity.rs` |
| hyrinx | 17 | 0 | 0 | 0 | `tray.rs` |
| hiro-nikaitou | 10 | 0 | 0 | 7 | `i18n/setup.ts` |
| Shahzeb Parkar | 9 | 0 | 0 | 9 | `store/theme-store.ts` |
| Sawastik Bhullar | 2 | 0 | 0 | 0 | `tray.rs` |
| Chandara H. Wei | 1 | 0 | 0 | 1 | `LanguageSwitcher.tsx` |
| **Total** | **18,676** | **6,869** | **1,802** | **≈7,721** | |

Every other identity in `git shortlog` has no surviving lines in source files. They
include all the n0 authors, Argha Saha, Mobin Mardi, Philipp Krüger and Ajo Jojo. Their work
was rewritten, or it lives only in non-source files such as locales and docs. Translations in
JSON locale files are copyrightable too, but they're out of scope here.

## 4. Contributor terms

- `CONTRIBUTING.md` has no licensing, CLA or sign-off clause. Its only "agree" is the Code
  of Conduct (line 153).
- `.github/PULL_REQUEST_TEMPLATE.md` has no license terms.
- No `CLA*`, `DCO*` or `TRADEMARK*` file exists.
- 4 commits in history carry `Signed-off-by`, which is ad hoc, not a DCO policy.

Contributions are therefore "inbound = outbound" at best: AGPL-3.0-only after 2025-10-30,
and Apache/MIT before. No one granted relicensing rights.

## 5. Conclusion

- **If tony grants an App Store exception and no one else does:**
  - 18,676 lines (28%) remain by other people.
  - Excluding UI-kit copies (6,869, which should be re-pulled from the MIT/permissive
    registries rather than rewritten), tests (1,802, which don't ship), workflows and code
    for other platforms, about **7,700 lines (≈11%) of iOS-relevant code** would need consent
    or a rewrite.
- **Where it concentrates:**
  - Eric Groom's iOS Swift plugin and share extension (1,050). This is the whole iOS
    integration, so either get his consent or rewrite it first.
  - Walnut/Nagasaki's receive and thumbnail paths: `commands.rs`, `useReceiver.ts`, `receive.rs`.
  - blackmouse572's theming and CSS: `index.css`, `theme-select-*`, `LanguageSwitcher.tsx`.
  - Alex V.'s custom-relay support (`relay.rs`, export and import).
  - Anantha's `tls_config.rs`.
  - Ruben's mobile plugin glue (`native-utils/src/*.rs`, `FileCopyProgressDialog.tsx`).
- **Consent from 5 people would cover ≈83%** of that 7,700: blackmouse572, Walnut/Nagasaki,
  Eric Groom, Alex V. and Ruben. The other 12 hold about 1,300 lines between them, which is
  small enough to rewrite.

## Caveats

- Blame credits the commit author. A contributor's PR that tony squash-merged under his own
  name would count as tony's, and code someone pasted from elsewhere counts as theirs. Both
  are unmeasured.
- `-M -C` tracks moves within a commit, not code rewritten in a new style. Line counts are a
  proxy for copyright, not a legal test of what is copyrightable. One-line fixes may not be
  copyrightable at all.
- The iOS-relevant split uses file paths. Shared files such as `commands.rs` may hold
  desktop-only functions behind `cfg`.
- Non-source files are excluded: locales, docs, `tauri.conf.json`, Xcode `project.yml` and
  Info.plist strings.
