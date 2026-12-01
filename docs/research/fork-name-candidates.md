# Fork name candidates

Checked 2026-12-01. This is a quick screen, not legal clearance. Before you commit to a name, run a proper trademark search in your markets (USPTO, EUIPO/TMview, UKIPO) and check the stores again.

What the name needs: short (1–2 syllables), easy to say and spell, works as a verb ("just ___ it to me"), and not close to AirDrop, Quick Share, Snapdrop, PairDrop, LocalSend, Blip, Send Anywhere, WeTransfer, DashBeam or sendme. Background is in [iroh-and-fork-publishing.md](iroh-and-fork-publishing.md) Part 2.

## Main finding

Every short English word I tried is already registered as `.app`, `.com` and `.io`. That includes about 70 coined spellings (`tossly`, `flingo`, `kitely`, `wefto` and others). The bare `.com` was taken for every name I tried. So plan on using the word as the brand and a prefixed domain (`get<name>.app`, `use<name>.app`) or a spelling variant (`wafty.app`). The app ID follows whichever domain you buy.

Category conflicts are as common as domain conflicts: **Ferry**, **Swoop** and **Chute** are each already the name of at least one file-sending app.

## How I checked

- **Domains:** RDAP queries to each registry. HTTP 200 = registered, 404 = not registered. For `.app` I used `pubapi.registry.google/rdap`, for `.com` `rdap.verisign.com/com/v1`, and for `.io` `rdap.identitydigital.services/rdap`. A made-up name (`qzxvbnmkw`) returned 404 on all three, which shows the 404 test works. I started with rdap.org, but it rate-limited me (HTTP 429). "Not registered" does not mean "for sale at normal price": premium pricing wasn't checked.
- **Apple App Store / Mac App Store:** the iTunes Search API (`itunes.apple.com/search`, US store). I searched the bare name, then `<name> file transfer` and `<name> send files`.
- **Google Play:** the `play.google.com/store/search?q=<name>&c=apps` results page (US). Only the first page was read.
- **Microsoft Store:** `apps.microsoft.com/search?query=<name>` in a browser. This was thin: only exact-prefix titles on the first results page were captured.
- **Web:** DuckDuckGo for `"<name>" send files app`. Only Ferry, Chute, Lob, Punt and Zoop were searched before DuckDuckGo showed a bot challenge, and Bing results through the `oc` CLI were unrelated noise.
- **GitHub:** `gh api users/<name>` (is the user or org name taken?) and repository search by name.
- **USPTO:** I searched each name on tmsearch.uspto.gov and counted exact-wordmark **live** filings in classes 009 (software), 038 (telecom) or 042 (SaaS). Only the first page of results was parsed, so for names with hundreds of results (Toss, Kite, Tote) a "0" means "none on page 1". I didn't search EUIPO or other offices.

## Candidates

Domains: **T** = registered, **F** = not registered.

| Name | .app / .com / .io | Free domain found | App stores | GitHub | USPTO (live, exact, cl. 009/038/042) | App ID (from free domain) | Verdict |
|---|---|---|---|---|---|---|---|
| **Waft** | T / T / T | `usewaft.app`; also `wafty.app` (and `.io`), `getwafty.app`, `getwafty.com` | Only "WAFT Radio" (Christian radio) on Apple and Play | `waft` is a user with 1 repo; WaftEngine and princeton-vl/WAFT repos exist (unrelated) | 0 (1 live WAFT mark, not tech; 15 results total) | `app.usewaft.android` / `app.usewaft.desktop` | **Clean.** Soft word ("waft it over"). |
| **Punt** | T / T / T | `getpunt.app` | Punt: Sports Fan Game, Punt League, PuntGPT (betting/sports); punt.app is a betting app | `punt` is a user with 0 repos | 0 (2 live, not tech) | `app.getpunt.android` / `app.getpunt.desktop` | **Clean in this category.** Sports and betting associations. |
| **Lobber** | T(.com) / F(.app) / T(.io) | `lobber.app` | None found | `lobber` is an org with 0 repos | 0 (2 results, none live) | `app.lobber.android` / `app.lobber.desktop` | **Clean**, and the exact `.app` is free. Clunkier than "Lob". |
| Chute | T / T / T | `getchute.app`, `chuteapp.app`, `usechute.app` | Chute (proxy tool, iOS), Chute — Clipboard & Notes (Mac) | `chute` is a user with 2 repos | 0 (3 live, not tech) | `app.getchute.android` | Best pun ("shoot it to me"), but chute.to ("Stupid Simple File Transfer"), chute.fyi (Mac→iPhone) and two other Mac tools called Chute already send files. **Category conflict.** |
| Lob | T / T / T | `getlob.app` | Lob - One Shot (game), Lob: Padel Americano | `lob` org (Lob.com) | **Lob.com, Inc. holds LOB in 009 and 042** | `app.getlob.android` | **Trademark conflict** (Lob, a well-known API company). |
| Zoop | T / T / T | `getzoop.app`, `zoopa.app` | Many: ZOOP social, Zoop document wallet, Zoop India, ZoopLIVE; "Zoop for Desktop, Mobile & Routers" | `zoop` org | **4 live in 009** (Suunto, ii Corp, Zooploop) | `app.getzoop.android` | **Crowded and trademarked.** |
| Ferry | T / T / T | `ferryit.app` | **"Ferry: Send Large Files" and "Ferry: Move Files Around" (iOS)**, plus useferry.dev, a Chrome extension called "Ferry: Send Files Nearby", theferryapp.com | `ferry` user; 33 "ferry file" repos | 1 in 009 (Ferry Automotive), 2 in 042 | `app.ferryit.android` | **Direct category conflict** (several file-sending apps). |
| Swoop | T / T / T | none found (`getswoop.app` T) | **"Swoop - Transfer files locally" (iOS)**; Swoop food delivery and towing; "Swoop Minimize" (MS Store) | `swoop` user; FileSwoop repo | **5+ live** in 009/042 (Swoop Inc., SwoopMe) | — | **Direct conflict.** |
| Fling | T / T / T | `usefling.app` | Fling dating app; Fling - Quick Capture Notes (Mac) | `fling` user | **FLING, Tiva Software, 009/042/045** | `app.usefling.android` | **Trademark and dating association.** |
| Toss | T / T / T | `usetoss.app` | **Toss (Viva Republica) finance super-app**; Toss voice note | `toss` org (Viva Republica) | 0 on page 1 of 862 (Viva Republica's mark not seen; not ruled out) | `app.usetoss.android` | **Collides with a large fintech brand.** |
| Kite | T / T / T | `sendkite.app` | Very crowded (Kite by Zerodha, Kite VPN, Kite Finance and others) | `kite` org; FileKite repo | 0 on page 1 of 828 | `app.sendkite.android` | **Too crowded.** |
| Plink | T / T / T | `useplink.app` | PLINK (gamer social), Plink by Pokerist, several Plinko games | `plink` user; a "plink - Peer-to-Peer File Transfer" GitHub project; PuTTY's `plink` tool | 1 in 009 (L'Oréal) | `app.useplink.android` | **Conflicts with PuTTY's plink and an existing P2P project.** |
| Tote | T / T / T | `usetote.app` | Tote: Save & Organize Anything; Tote grocery list; TOTE Maritime | `tote` user | 0 on page 1 of 1,464 | `app.usetote.android` | Weak verb ("tote it to me"); crowded. |
| Volley | T / T / T | none found | Volley (video messaging), many volleyball games | `volley` org; **Google's Volley Android HTTP library** | **3 live** (Volley Inc., Volley LLC) | — | **Collides with Google's Volley library.** |
| Hithr | T(.com) / F(.app) / T(.io) | `hithr.app` | None found | `hithr` org | **HITHR, Inc. holds it in 009** | `app.hithr.android` | **Trademark conflict**; hard to spell anyway. |

Rejected at the domain stage: these were taken on `.app`, `.com` and `.io`, and every prefixed or respelled form I tried was taken too: wisp, wend, yonder, kestrel, skiff, flit, boop, whisk, scoot, hatch, plonk, jetty, zipwire, and about 30 coined spellings.

## Top 3

1. **Waft**: the cleanest result. No file-transfer app, no tech trademark, `usewaft.app` and `wafty.app` are free, and "waft it over" fits files drifting between your devices.
2. **Punt**: a punchy one-syllable verb ("punt it to me"). `getpunt.app` is free and there's no tech-class trademark; the only cost is its sports and betting associations.
3. **Lobber**: the only candidate whose exact `.app` (`lobber.app`) is free, with no apps or live marks. It's the safe fallback if you'd rather own `<name>.app` outright.

Runner-up: **Chute** has the best pun, but at least four small apps already send files under that name, so it would be hard to stand out in store search.

## Round 2

Checked 2026-12-01. Same caveat as above: a quick screen, not legal clearance.

Brief: Waft is the fallback, but it sounds too close to "beam" and doesn't say what the app is for. This round looks for names about **handing things over**: to your own devices, and to new people (contacts, someone nearby, a link or QR). It must work in "send it with ___" and stay clear of AirDrop, Quick Share, Nearby Share, Snapdrop, PairDrop, LocalSend, Send Anywhere, WeTransfer, Blip, Ferry, Swoop and DashBeam. Round 1 names weren't screened again.

### Ideas

- **One real word:** Baton, Handful, Overhand, Satchel, Kith, Bandy, Passel, Slip, Tuck, Palm, Proffer, Mitt, Pocketful, Doorstep, Tandem.
- **Two short words joined:** Pass Along, Hand Me (Handme), Nearhand, Hand2Hand, Kinsend, Carrybox, Passwell, Tohand.
- **Light coinage:** Handby (hand + nearby).

Not screened, and why: Handover (too close to Apple's Handoff), Palm (Palm Inc. and webOS history), Hand2Hand (looks like a marketplace), Kinsend (an existing SMS marketing company, from memory, **unverified**), Mitt and Proffer (weak verbs), Pocketful, Carrybox and Doorstep (sound like storage or delivery), Passwell (sounds like a password manager), Tohand (hard to read), Tandem (a crowded name, including Tandem Diabetes). Handby was checked partly: `handby.app` and `handby.com` are taken, `gethandby.app` is free; nothing else was checked.

### How I checked

Same as round 1, with these changes:

- **Domains:** RDAP to the registries directly (`pubapi.registry.google` for `.app`, Verisign for `.com`), with retries on HTTP 429. The made-up control name `qzxvbnmkw` returned 404 everywhere. `.io` wasn't checked this round.
- **Microsoft Store:** the store's search API (`apps.microsoft.com/api/products/search`), first page only, titles containing the name.
- **USPTO:** the tmsearch.uspto.gov search API, called from the site in a browser. I read the first 100 hits and counted exact-wordmark **live** marks in classes 009, 038 or 042. Baton, Slip and Tuck have more than 100 hits, so their counts are a lower bound.
- **Web:** DuckDuckGo blocked the `oc` CLI with a bot challenge, so the "is there already a file-sending app called this" check went through Claude's web search instead (`"<name>" app file sharing`). None of the clean names below turned up a file-sending app.

### Candidates

Domains: **T** = registered, **F** = not registered.

| Name | .app / .com | Free domain found | App stores | GitHub | USPTO (live, exact, cl. 009/038/042) | App ID (from free domain) | Verdict |
|---|---|---|---|---|---|---|---|
| **Nearhand** | T / T | `getnearhand.app`, `usenearhand.app` | None found (Apple, Play, MS) | `nearhand` is a user with 0 repos | 0 (no results at all) | `app.getnearhand.android` / `app.getnearhand.desktop` | **Clean.** An old word meaning "close by" that reads as "near" + "hand". People may need to see it written once. |
| **Handme** | T / T | `gethandme.app`, `usehandme.app` | Apple: "Hand Me Down Resale", "Hand Me Down: Clothing Tracker"; Play: none | `handme` is a user with 1 repo | 0 (1 HANDME and 1 HAND ME, both dead) | `app.gethandme.android` | **Clean.** Literal ("hand me that file"). The only drawback is the "hand-me-down" (second-hand) reading. |
| **Bandy** | T / T | `usebandy.app`, `bandyit.app` (`getbandy.app` T) | Bandy sport apps (Bandygrytan, Bandyplay), "Bandy - Band Collaboration" | `bandy` is a user with 0 repos | 0 (2 live, not tech) | `app.usebandy.android` | **Clean in this category.** "Bandy it about" means passing something back and forth. Bandy is also a Nordic ice sport. |
| **Passel** | T / T | `getpassel.app`, `usepassel.app` | **Apple: "Passel - Connect Seamlessly"** (meeting scheduling, Zech Tech LLC); Play: Passel, Passel Farms | `passel` is a user with 1 repo | 0 (1 live, not tech) | `app.getpassel.android` | **Mostly clean.** A meeting-scheduling and contacts app already uses the name. It's a noun ("a passel of files"), not a verb, and close to "parcel". |
| Satchel | T / T | `usesatchel.app` (`getsatchel.app` T) | Crowded: **Satchel One** (large UK school platform), Satchel Auto Paste & Clipboard, Satchel - Web Clipper, Link Satchel, Satchel money app | **`satchel` is free** | 0 (1 live, not tech) | `app.usesatchel.android` | Nice "your stuff" image and the GitHub name is free, but store search is crowded and it's a weak verb. |
| Overhand | T / T | `getoverhand.app`, `useoverhand.app` | **"Overhand: Remote Desktop"** (iPhone→Mac remote control), Overhand knot puzzles | `overhand` is a user with 0 repos | **1 live in 009** (a Shenzhen company) | — | **Adjacent conflict**: a device-to-device app plus a software mark. |
| Pass Along | T / T (`passalong`) | `getpassalong.app`, `usepassalong.app` | None found | `passalong` is an org with 0 repos | **PASS ALONG LLC, live in 042** | — | **Trademark conflict** in SaaS. Long as a name, too. |
| Handful | T / T | `usehandful.app` | Crowded: Handful to-do, food tracker, gratitude and menu bar task apps | `handful` is an org with 3 repos | **1 live in 009/042** (an individual) | — | **Crowded, with a tech mark.** |
| Baton | T / T | `sendbaton.app`, `batonapp.app` (get/use T) | Crowded: Baton music, chores, fitness, Baton - AI Chatbot Monitor | `baton` is a user with 12 repos | **4+ live** (Baton Systems 009/042, Interra 009, Bracket 009/038/042, Stoke Studio 042) | — | **Trademark conflict**, though "pass the baton" is the best image of the batch. |
| Kith | T / T | `kithapp.app` (get/use T) | Kith (fashion retail), Kith Ivy | `kith` is a user with 0 repos | **Kith Retail LLC, 3 live in 009** | — | **Conflicts with a well-known fashion brand.** |
| Slip | T / T | none (`getslip`, `useslip`, `slipit` .app all T) | Very crowded (Slip puzzles, sleep, betting, payslips) | `slip` is a user with 17 repos | **4+ live in 009/042** | — | **Rejected.** |
| Tuck | T / T | none (`gettuck`, `usetuck`, `tuckit` .app all T) | "Tuck: Save Links & Screenshots", tuck notes, Tuck: Notes for Two | `tuck` is a user with 3 repos | **Tuck Labs LLC, live in 009/042** | — | **Rejected**, and "tuck" means storing, not sending. |

Unverified: Play Store results are from the first results page only (Nearhand, Handme and Overhand returned no matching titles). Microsoft Store results come from the API's first page. Premium domain pricing wasn't checked. EUIPO and UKIPO weren't searched.

### Top 5

1. **Nearhand**: "near" covers people close by and "hand" covers handing over. It has no apps, no trademarks and no USPTO results at all, and `getnearhand.app` is free.
2. **Handme**: the most literal fit ("hand me that file"), with nothing live in the stores or at USPTO. The "hand-me-down" echo is the cost.
3. **Bandy**: passing things back and forth between your own devices and other people. It's a real verb with no tech conflicts; Scandinavian users will think of the sport.
4. **Passel**: "a passel of files" for a bundle you hand to someone new. It's clean at USPTO, but a contacts and meetings app already uses the name on iOS.
5. **Satchel**: the bag that carries "your stuff" from device to device, and the GitHub name is free. Store search is crowded (Satchel One) and it doesn't work as a verb.

**Compared with Waft:** Waft still has the cleanest result overall (no apps, no tech marks, `usewaft.app` and `wafty.app` free). But it describes files drifting, not handing over, so it says nothing about other people. Nearhand and Handme are about as clean as Waft (prefixed `.app` free, no live tech marks, no store conflicts) and say what the app is for. Nearhand is the closest like-for-like replacement.
