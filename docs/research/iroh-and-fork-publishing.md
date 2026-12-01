# iroh usage, fork branding and store publishing

Research notes, 2026-12-01. Versions checked: `iroh` 1.3.0, `iroh-blobs` 0.104.1,
`iroh-mdns-address-lookup` 0.4.0 (from `src-tauri/Cargo.lock`, sources read from the
local cargo registry copy of those exact crates).

> This is research, not legal advice. Talk to a lawyer before shipping a store build
> that depends on the licensing conclusions in Parts 2 and 3.

## Answers

1. **iroh is used mostly well.** The checks found two real bugs and some waste:
   - **Bug: sends fail when there is no internet.** Every send waits up to 30 s for a
     relay and then *returns an error* (`engine/protocol/src/send.rs:203-208`, the `?`
     on `timeout(...)`). With the default relay mode, a send on a LAN with no internet
     fails, even to a paired device on the same Wi-Fi. Found by reading the code; not
     reproduced.
   - **Bug: Android never tells iroh the network changed.** iroh's docs say Android
     doesn't expose network changes to native code, so the app must call
     `Endpoint::network_change()` itself. Nothing in the repo calls it.
   - **Waste: duplicate and unneeded pkarr publishing.** `presets::N0` already adds the
     n0 `PkarrPublisher`, and the code adds a second one on top. Every one-off send
     endpoint also publishes its throwaway ID to n0's DNS, which isn't needed because
     the tickets carry addresses.
   - **Per-transfer endpoints** cost a relay connection, net-report probes and a fresh
     hole punch per transfer. They're worth keeping for ticket and QR sends, because they
     keep the device's real identity out of shared tickets. For paired sends, serving
     blobs on the long-lived control endpoint would make them faster.
2. **The upstream is `tonyantony300/dashbeam`.** It used to be "AltSendme" and renamed
   itself to **DashBeam** (commit `e2409aa`, 2026-07-23). It grew out of n0's `sendme`.
   So this fork doesn't just "use the name DashBeam": it uses *upstream's* current name,
   icon, bundle IDs, domain, updater feed, web app and Play listing. AGPL-3.0 doesn't
   require a rename. Store impersonation rules and trademark law make one necessary.
3. **Google Play: yes, with work.** No Play policy bans AGPL software, and upstream itself
   ships there. The fork needs its own `applicationId`, name and icon, a public source
   link, and a foreground-service declaration with a demo video.
4. **Apple App Store: not safely under AGPL alone.** The FSF's position is that Apple's
   Usage Rules add restrictions the GPL family forbids (the GNU Go case). VLC went back on
   the App Store only after relicensing (MPL-2.0 dual license). Upstream has about 70
   contributor identities, no CLA, no App Store exception, and no App Store presence.
   An iOS release would need every copyright holder to grant an extra permission, or
   the code from anyone who declines rewritten.
5. **iOS also has technical limits.** The local-network prompt and Bonjour entries are
   already configured. The app declares no background modes, so presence and transfers
   stop when it's in the background. The multicast entitlement must be requested from Apple.

---

## Part 1: How iroh works, and are we using it well?

### 1.1 The connection model (iroh 1.3)

| Concept | What the source says | Source |
| --- | --- | --- |
| **Endpoint ID** | Each endpoint has a `SecretKey`. Its public key is the `EndpointId` and the TLS identity, so connections are authenticated against it. If no key is set, a new one is generated. | `iroh-1.3.0/src/lib.rs:81-94`; `src/endpoint.rs:523-531` (`Builder::secret_key`) |
| **Relays** | At startup the endpoint runs a latency test and picks the closest relay as its *home relay*. Peers reach it there first, then try a direct path. Relays only forward encrypted packets keyed by `EndpointId` and can't decrypt them. Relays also offer QAD and help with hole punching. | `src/lib.rs:64-117`; `iroh/docs/relays.md` (github.com/n0-computer/iroh) |
| **What a relay sees** | Which endpoint IDs talk, when, how much traffic, and client IPs. It never sees content. (The IP and timing part is inferred from "forwarding … based on the EndpointId" plus the relay being a TCP/TLS server.) | `src/lib.rs:97-110` |
| **Address lookup** | A pluggable `AddressLookup` registry. `Builder::address_lookup` *adds* a service; `clear_address_lookup` removes all. Lookup runs when a remote has no selected path, alongside any addresses the app supplied, and errors from individual services are ignored. | `src/endpoint.rs:596-619`; `src/socket/remote_map/remote_state.rs:869-899` |
| **pkarr / DNS** | `PkarrPublisher` signs and publishes your relay URL and addresses. `PkarrResolver` resolves over HTTPS. `DnsAddressLookup` resolves over real DNS (not in browsers). | `src/endpoint/presets.rs:95-134` |
| **mDNS** | `iroh-mdns-address-lookup`: finds endpoints "on your local network, no relay or outside internet needed". Service name `irohv1` (`_irohv1._udp.local`). `.advertise(false)` resolves without advertising. | `iroh-mdns-address-lookup-0.4.0/src/lib.rs:1-4, 83, 176-193` |
| **Hole punching / paths** | Connections start on the relay path and add direct paths once NAT traversal succeeds. iroh 1.x uses QUIC multipath (`max_concurrent_multipath_paths`). The default path selector prefers low RTT and IPv6, treats the relay as a backup, and is "sticky" to avoid flapping. `Connection::paths()` is a snapshot; `paths_stream()` and `path_events()` observe changes. | `src/endpoint/connection.rs:1170-1216`; `src/endpoint/quic.rs:105-160`; `src/endpoint.rs:840-848` |
| **Presets** | `Empty`: nothing. `Minimal`: only the crypto provider. `N0`: Minimal + n0 `PkarrPublisher` + `PkarrResolver` + `DnsAddressLookup` (not in browsers) + default n0 relays. | `src/endpoint/presets.rs:26-140` |
| **RelayMode** | `Default` (n0 relays), `Custom(RelayMap)` (must have at least one relay, or `bind` fails), `Disabled` (relay transport removed). | `src/endpoint.rs:555-590, 2015-2034` |
| **Tickets / `EndpointAddr`** | `EndpointAddr` = ID + set of `TransportAddr` (`Relay(url)` / `Ip(addr)`). `Endpoint::addr()` returns the current one. `online()` waits until at least one home relay is connected, and **never returns while no relay is reachable**. | `src/endpoint.rs:1215, 1355-1390` |
| **Browser (wasm)** | No socket APIs, so no direct addresses: "an `EndpointAddr` that only contains a relay URL". IP transports, `bind_addr` and `DnsAddressLookup` are compiled out (`cfg(not(wasm_browser))`). Browser traffic is relay-only. | `src/endpoint.rs:1305-1320`; `presets.rs:130-134` |
| **Custom transports (e.g. Bluetooth)** | Exist, but are **unstable**: `Builder::add_custom_transport` and `path_selector` sit behind the `unstable-custom-transports` feature, with "no semantic versioning guarantees". There's an upstream `examples/custom-transport.rs`. iroh doesn't ship a Bluetooth transport. | `src/endpoint.rs:812-855`; `iroh-1.3.0/Cargo.toml` `[features]` |
| **Network changes** | "some systems like android do not expose this functionality to native code … This function allows for notifying iroh of any potential network changes." | `src/endpoint.rs:1650-1666` (`network_change`) |

### 1.2 How this repo uses it

| Endpoint | Preset / lookup | Identity | File |
| --- | --- | --- | --- |
| **Control** (long-lived; pairing, presence, invites) | Default: `N0` **+ another `PkarrPublisher::n0_dns()`**. Custom: `Minimal` + custom pkarr pub/resolve (+DNS). mDNS added later when discoverability isn't `Off`. `PairedOnlyHook` gates the control ALPN. | persistent device key | `engine/native/src/node.rs:2134-2245`, `lan_discovery.rs:29-37`, `node.rs:834, 969` |
| **Send** (one per share) | Default: `N0` (publishes to pkarr). Adds another n0 publisher for `Id` tickets. Custom: `Minimal` + custom publisher. Blobs + metadata ALPNs. No mDNS. | ephemeral (`get_or_create_secret` → `SecretKey::generate()`) | `engine/native/src/send.rs:41-90`; `engine/protocol/src/types.rs:205-218` |
| **Receive** (one per download) | `Minimal`, no ALPNs. Address lookup only if the ticket has no addresses. No mDNS. | ephemeral | `engine/native/src/receive.rs:36-69` |
| **Web send/receive** | `N0` / `Minimal`, `AddrInfoOptions::Relay` tickets | ephemeral | `engine/wasm-io/src/send.rs:26-38`, `receive.rs:25-37`; `wasm-bridge/src/lib.rs:201, 275` |
| **Desktop/mobile ticket type** | `AddrInfoOptions::RelayAndAddresses` (relay URL + all direct IPs) | — | `src-tauri/src/commands.rs:238, 2272`; `engine/protocol/src/types.rs:151-174` |

Paired sends ship a `blob_ticket` over the control connection (`engine/protocol/src/control.rs:25`).
The receiver then dials it with a fresh receive endpoint. `run_share_on_endpoint`, which
would share on an existing endpoint, is exported but has no caller
(`engine/protocol/src/send.rs:232`, `lib.rs:46`).

### 1.3 Audit answers

**Are per-transfer endpoints wasteful?** Partly. Each one binds new sockets and starts
net-report probes. It also connects to a relay: the sender waits for `online()`
(`protocol/src/send.rs:203-208`), then hole-punches from scratch. The receiver also
rebuilds remote state the control endpoint already had. On the plus side, they keep the
persistent device ID out of tickets and QR codes, which can be forwarded. They keep the
blobs ALPN off the control endpoint, and they can't clash with the control endpoint's
relay registration (comment at `native/src/send.rs:39-41`). **Verdict:** keep them for
ticket, link and QR shares. For paired and Nearby sends, serve `iroh_blobs::ALPN` on the
control endpoint, gated by `PairedOnlyHook` to paired peers, and dial it with the
existing `PairedConnectionManager` connection's endpoint. That reuses a warm, already
hole-punched path and removes the relay round trip.

**Do one-off endpoints lack mDNS, and does it matter?** Yes, none of them register
mDNS. It mostly doesn't matter. Desktop and mobile tickets are `RelayAndAddresses`, so
the receiver gets the sender's LAN IPs in the ticket, and iroh tries supplied addresses
directly (`remote_state.rs:870-880`). It matters only for `Id`-only tickets (none of the
current app paths make them) and when the sender's addresses change after the ticket is
made.

**Does an offline LAN (no internet) work?**
- *Paired presence:* yes, **if** discoverability isn't `Off` and multicast works. The
  control dial address holds only relay URLs (`pairing_util.rs` `build_control_connect_addr`).
  iroh still runs address lookup alongside because no path is selected, so mDNS supplies
  the LAN address while pkarr and DNS fail quietly (`remote_state.rs:886-899`). With
  `Discoverability::Off`, no mDNS is registered at all (`nearby.rs:32-33`,
  `node.rs:834`), so offline paired presence can't work.
- *The "network ready" flag* is set only after `online()` (`node.rs:2234-2242`), which
  never returns offline. The UI then shows paired devices as not ready
  (`frontend/src/components/pairing/DevicePairingStatus.tsx:70`). I didn't check what
  that looks like.
- *Sending:* **broken offline.** `run_share_session` does
  `timeout(30s, ep.online()).await?`, so with `RelayMode::Default` and no internet the
  send fails after 30 s, even though the ticket would carry working LAN addresses.

**Presets, relay config, lookup, connection reuse, path observation:**
- Control endpoint, default mode: `N0` plus an explicit `PkarrPublisher::n0_dns()` means
  **two publishers to the same server** (`presets.rs:125` + `node.rs:2180`). Remove the
  explicit one.
- Send endpoint, default mode: `N0` publishes every throwaway endpoint to n0's DNS, even
  though the comment says publishing is meant only for `Id` tickets (`send.rs:61-64`).
  Use `Minimal` + `PkarrResolver`/`DnsAddressLookup` as needed, and add the publisher
  only for `Id` tickets. That saves an HTTPS publish per send and leaks less metadata
  to n0.
- `has_direct_path` polls `conn.paths()` every 100 ms (`node.rs:54-65`). It works, but
  `Connection::paths_stream()` / `path_events()` do this without polling
  (`connection.rs:1184-1216`). Low priority.
- No `network_change()` call anywhere (repo-wide grep). On Android, register a
  `ConnectivityManager.NetworkCallback` in the native-utils plugin and forward it to
  `endpoint.network_change()`. The README advertises roaming ("Switch Wi-Fi, cellular …
  without dropping"), which depends on this on Android.
- Relay config: `RelayMode::Custom` with a probe and fallback policy
  (`protocol/src/relay.rs:219-243`) is a reasonable use. Custom-infra endpoints use OS
  CA trust (`with_system_ca_if_custom`); fine.
- Deprecated APIs: none found. The code already uses the 1.x names (`address_lookup`,
  `EndpointAddr`, `presets`, `EndpointHooks`, `home_relay_status`). I didn't compile
  with `-D deprecated` to confirm.

### 1.4 Recommendations (ranked)

| # | Change | Impact | Effort |
| --- | --- | --- | --- |
| 1 | Don't fail sends when `online()` times out: log it and build the ticket from whatever `addr()` has (LAN IPs) | High (offline LAN sends) | XS: `protocol/src/send.rs:203-208, 251-256` |
| 2 | Call `Endpoint::network_change()` from an Android network callback (control endpoint + live transfer endpoints) | High (Android roaming) | S–M |
| 3 | With `Discoverability::Off`, still register mDNS with `.advertise(false)` so paired peers resolve offline | Medium | XS |
| 4 | Drop the duplicate `PkarrPublisher::n0_dns()` on the control endpoint; stop publishing throwaway send endpoints | Medium (traffic, privacy) | XS |
| 5 | Serve blobs on the control endpoint for paired and Nearby sends (reuse warm paths) | Medium (paired send start-up time) | M |
| 6 | Set "network ready" on the first direct or mDNS sighting too, not only on relay `online()` | Low–Medium | S |
| 7 | Replace the `paths()` polling with `path_events()` | Low | S |
| 8 | Bluetooth or other transports: only via the unstable `unstable-custom-transports` API; wait | — | L |

---

## Part 2: The fork, name, icon, branding

### 2.1 Upstream and lineage

- **Origin remote:** `github.com/Today20092/dashbeam`. GitHub reports it `isFork: true`,
  with parent `tonyantony300/dashbeam` (`gh repo view`).
- **Upstream:** `tonyantony300/dashbeam`, created 2025-10-17, AGPL-3.0, homepage
  `https://dashbeam.net`, ~10.4k stars (`gh repo view`, 2026-12-01).
- **It renamed itself:** `assets/rename-banner.svg` reads "AltSendme is now DashBeam".
  It was added in `e2409aa` (tony, 2026-07-23), "chore(rename): update project name and
  references from AltSendme to DashBeam".
- **Lineage:** the first commits are Rüdiger Klaehn's `sendme` (n0), from 2023-12-12
  (`git log --reverse`). GitHub reports `n0-computer/sendme` as Apache-2.0. The AGPL
  LICENSE was added on 2025-10-30 (`124dab1`). The permissive sendme code is compatible,
  but its notices must be kept. I didn't check whether surviving sendme files keep them.
- **Copyright holders:** 70 author identities in `git shortlog -sne HEAD` (some are
  duplicates). Top authors are "tony"/"tony antony" (~800 commits). The crates list
  `authors = ["Tony Antony …"]` (`engine/Cargo.toml:9`). No CLA, DCO, TRADEMARK or
  branding-policy file exists in upstream's root (`gh api …/contents`) or in this repo
  (`git grep -i "trademark|contributor license|CLA"` matches only `LICENSE`).
  `CONTRIBUTING.md` has no licensing clause. Each contributor therefore keeps copyright
  in their own work.

### 2.2 What AGPL-3.0 requires of a fork (gnu.org/licenses/agpl-3.0.html)

- **Keep notices** (§4): copyright notices, the license notices and the no-warranty notices.
- **Mark changes** (§5a): "prominent notices stating that you modified it, and giving a
  relevant date".
- **Same license for the whole work** (§5c), with no "further restrictions" (§10).
- **Appropriate Legal Notices** in interactive UIs (§5d): copyright, no warranty, and how
  to view the license. The app links `LICENSE` (`frontend/src/lib/version.ts:8`), but to
  *upstream's* copy.
- **Corresponding Source** with every binary (§6), including APK/IPA/MSI and the hosted
  wasm web app.
- **§13 network use:** if you modify the program, users "interacting with it remotely
  through a computer network" must be offered the source of *your* version. The hosted
  web app clearly counts. A peer receiving files from a modified desktop app arguably
  does too (interpretation, unverified). In practice: a "Source code" link to *this
  fork's* repo and tag in the About screen and on the web app.
- **Renaming:** AGPL neither requires nor forbids it. §7(e) lets licensors decline
  "rights under trademark law for use of some trade names, trademarks, or service
  marks". So the license gives no trademark rights, and the name is governed by trademark
  law and store rules (5.2.1 Apple, Impersonation Google; see Part 3). I didn't check
  whether "DashBeam" is a registered trademark.

### 2.3 Rename status: leftover upstream branding and infrastructure

The fork has done **no fork-specific rebrand**. Everything below is upstream's live identity:

| Kind | Where | What |
| --- | --- | --- |
| App name | `src-tauri/tauri.conf.json:3`, fastlane `title.txt`, `package.json:2` | `DashBeam` (upstream's name) |
| Bundle / app IDs | `tauri.conf.json:6` `com.dashbeam.desktop`; `tauri.android.conf.json:3` `com.dashbeam.android`; flatpak `net.dashbeam.DashBeam` | Upstream's IDs. `com.dashbeam.android` is upstream's live Play listing (`README.md:115`) |
| Icons | `src-tauri/icons/*`, `src-tauri/ios/app-icon.svg`, `assets/header.png`, fastlane images | Upstream's artwork |
| **Auto-updater** | `tauri.conf.json:76-81`: endpoint `github.com/tonyantony300/dashbeam/releases/latest/download/latest.json` + upstream's minisign pubkey | **Fork builds would update themselves to upstream's binaries.** Replace both. |
| Release notes | `frontend/src/lib/release-notes.ts:146` `REPO = 'tonyantony300/dashbeam'` | Fetches upstream's GitHub releases |
| Web app / links | `frontend/src/lib/receive-link.ts:3` `https://app.dashbeam.net/receive`; `version.ts:6-17` (site, downloads, compare, privacy, license, repo) | Share links open **upstream's** hosted web app |
| Deep links / universal links | `tauri.conf.json:70` host `app.dashbeam.net`; `ios/project.yml:131-132` `applinks:app.dashbeam.net` | The fork can't serve `apple-app-site-association` / `assetlinks.json` on upstream's domain |
| Winget / Flatpak / docs | `.github/workflows/publish-winget.yml:28-64` (`TonyAntony.DashBeam`), `flatpak/*`, `README*`, `CONTRIBUTING.md`, `SECURITY.md`, `PRIVACY.md`, issue template, `commitlint.config.js`, `FUNDING.yml` | Upstream URLs, sponsor and contact |
| Old-name internals | `engine/protocol/src/control.rs:3,5` ALPN `altsendme/control/1`, auth label; `engine/native/src/secret_store.rs:5` keychain service `alt-sendme`; Windows context menu legacy verb | Not user-visible. Changing the ALPN breaks pairing with upstream devices (choose on purpose). Changing the keychain service loses existing identities unless migrated. |
| Network infra | iroh `RelayMode::Default` + `presets::N0` → n0's public relays and pkarr/DNS (`infra/README.md:3`) | Not upstream's servers, but a third-party dependency. n0's free relays fit production poorly, so plan to self-host (`infra/relay`, `infra/dns`). |
| Analytics / crash reporting | none found (grep for sentry/posthog/aptabase/telemetry in manifests) | — |

For a store release, replace the name, icons, app IDs, updater endpoint and key, web
app domain and associated domains, and the source and license links. Then add a
"Based on DashBeam by Tony Antony (AGPL-3.0); modified by …, <date>" notice in the
About screen and README.

---

## Part 3: Can this fork ship on the App Store and Google Play?

### 3.1 Google Play

- **License:** no Play policy forbids AGPL or GPL apps. The Developer Distribution
  Agreement defines "Products" broadly (play.google/developer-distribution-agreement.html §1).
  Upstream ships the same code on Play (`README.md:115`). Users can still sideload,
  modify and redistribute, so there's no GPL "further restriction" conflict. That's the
  usual reading; the FSF hasn't flagged Play the way it flagged Apple. Unverified as a
  formal FSF statement.
- **Must do:**
  - Use a new `applicationId` (package names are unique, and upstream owns `com.dashbeam.android`).
  - Use a new title and icon. The Impersonation policy forbids "app icons, descriptions,
    titles … that could mislead users about your app's relationship to someone else or
    another app" (support.google.com/googleplay/android-developer/answer/9888374).
  - Link the fork's source from the listing and the app (AGPL §6 and §13).
  - Sign with your own key.
- **Foreground service:** `PresenceService` uses `foregroundServiceType="connectedDevice"`
  with `FOREGROUND_SERVICE_CONNECTED_DEVICE` + `CHANGE_WIFI_MULTICAST_STATE`
  (`src-tauri/plugins/tauri-plugin-native-utils/android/src/main/AndroidManifest.xml:7-27`).
  Android lists `CHANGE_WIFI_MULTICAST_STATE` as a qualifying permission for
  `connectedDevice` (developer.android.com/develop/background-work/services/fgs/service-types).
  Play requires each FGS type to be declared in Console "App content" with a description
  and a **demo video**. The use must be "initiated by the user or … user perceptible"
  (answer/13392821, answer/13315670).
  - Always-on *presence* is the part most likely to be questioned in review.
  - For the transfers themselves, Play points to **user-initiated data transfer jobs**
    (developer.android.com/develop/background-work/background-tasks/uidt).
- **Local network / storage:**
  - Multicast needs `CHANGE_WIFI_MULTICAST_STATE` (present).
  - Storage permissions are capped at `maxSdkVersion="28"` (`src-tauri/gen/android/app/src/main/AndroidManifest.xml:52-53`), so newer Android uses scoped storage. Good: no broad storage permission to justify.
  - Fill in the Data safety form: no data collected, but n0 or your relays see IPs and endpoint IDs.

### 3.2 Apple App Store

- **The conflict (FSF):** "the App Store Terms of Service impose restrictive limits on
  use and distribution for any software distributed through the App Store, and the GPL
  doesn't allow that". The FSF says this "would apply to all versions of the GNU GPL and
  AGPL". Its key point is that the Usage Rules apply "**in addition to** any other terms"
  (fsf.org/blogs/licensing/more-about-the-app-store-gpl-enforcement, about GNU Go, which
  Apple then removed).
- **Current Apple terms:** the Media Services Terms still bind apps to "Usage Rules", and
  the Standard EULA grants a "nontransferable license … as permitted by the Usage Rules".
  A developer may supply a Custom EULA, but the Usage Rules still apply
  (apple.com/legal/internet-services/itunes/us/terms.html, sections F and "Licensed
  Application End User License Agreement").
- **VLC precedent:** VideoLAN returned "back on the App Store" with VLC for iOS "bi-licensed
  under both the Mozilla Public License Version 2 as well as the GNU GPL v2 or later. The
  MPLv2 is applicable for distribution on the App Store" (videolan.org/press/ios2out.html).
  For the libVLC relicensing, "all the developers have agreed … but a famous one, who
  refused to answer. His code was therefore rewritten" (videolan.org/press/lgpl-libvlc.html).
  The 2011 removal date isn't confirmed from a primary source here.
- **Upstream status:**
  - The README links Google Play only. Neither upstream's nor this repo's README mentions
    the App Store or TestFlight (grep).
  - No CLA, so contributors keep their copyrights (2.1).
  - Upstream has no App Store exception or §7 additional permission (LICENSE is the stock text).
- **What this fork would need, concretely:**
  1. A written **additional permission** (AGPL §7 allows them) that lets the work be
     distributed through app stores whose terms restrict use. It needs agreement from
     every copyright holder whose code ships in the iOS build: Tony Antony and the ~70
     contributor identities. Alternatively, a dual license (e.g. MPL-2.0) agreed by the
     same people.
  2. Rewrite or remove the code of anyone who declines (the VLC approach).
  3. Third-party deps: iroh, iroh-blobs and sendme are permissive (MIT/Apache; I checked
     only sendme). A `cargo deny` license check (`deny.toml` exists) should confirm that
     no other copyleft crate ships in the IPA.
  4. A new name, icon and bundle ID. Guideline 5.2.1 forbids "copycat representations,
     names" and says apps "should be submitted by the person or legal entity that owns or
     has licensed the intellectual property". Guideline 4.1(a) warns against making
     "minor changes to another app's name or UI".
  5. The fork's *own* new code can be dual-licensed by its author right away. That alone
     doesn't fix the upstream code.
- **iOS technical constraints:**
  - `NSLocalNetworkUsageDescription` and `NSBonjourServices: [_irohv1._udp]` are already
    set (`src-tauri/ios/project.yml:104-110`). That matches the mDNS service name
    `irohv1` (`iroh-mdns-address-lookup-0.4.0/src/lib.rs:83`).
  - Raw multicast needs the `com.apple.developer.networking.multicast` entitlement, which
    Apple grants on request. The repo's own comment says so (`project.yml:106-107`), but it
    isn't in the entitlements list (`project.yml:130-134`). I couldn't fetch Apple's
    TN3179 (JS page), so this is unverified against Apple's docs.
  - No `UIBackgroundModes` are declared. Guideline 2.5.4 allows background services only
    "for their intended purposes: VoIP, audio playback, location, task completion, local
    notifications". Expect the iroh endpoint to be suspended in the background, so no
    always-on presence. A transfer can only finish briefly via background-task APIs
    (unverified for long transfers).
  - Associated domains point at `app.dashbeam.net`, which needs your own domain.

### 3.3 Bottom line

| Store | Allowed? | Blocking work |
| --- | --- | --- |
| Google Play | Yes | New package ID, name and icon; source link; FGS declaration and video; your own updater-free build (Play updates the app) |
| Apple App Store | Not under plain AGPL (FSF position) | Additional permission or relicense from all upstream copyright holders (or rewrites); new name, icon, bundle ID and domain; multicast entitlement; accept no background presence |
