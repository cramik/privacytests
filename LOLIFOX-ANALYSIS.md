# Lolifox: what is inside the anime Mullvad Browser fork

Static analysis of the macOS build `lolifox-macos.dmg` from the October 2026
archive, compared with the official Mullvad Browser 15.0.26 DMG (the same
code base). The app was unpacked, not run on macOS.

- Archive item: <https://archive.org/details/lolifox-oct26>
- File: `lolifox-macos.dmg`, 171,827,245 bytes
- SHA-256: `06d7afa8f1fbe3f002741dea4e7f99765b72d9d74b565634cea15dd0b0fb4651`
- App: `Lolifox.app`, `CFBundleIdentifier` `app.lolifox.app.lolifox.browser`
- Display version: 15.0.26 (Gecko 140.17.0, build 20261020213900)
- Update URL: `https://lolifox.app/update_responses/update_1/...`

## Short version

Lolifox is a real Mullvad Browser fork. The Mullvad protections are intact:
same base profile, uBlock Origin 1.75.0 and NoScript 13.6.36, telemetry still
off. On top it adds a large anime feature set (191 new front-end files, 20 new
privileged modules).

Three things deserve attention:

1. **A heartbeat with a persistent install ID.** The browser POSTs a random
   UUID, platform, version and update channel to `https://lolifox.app/api/heartbeat`
   on every start, then every 12 hours, and on update events. It is on by default.
   The privacy page says the ping contains **no install ID**. The code sends one.
2. **The app is unsigned and not notarized.** The bundle has no
   `_CodeSignature` and no `CodeResources`; the Intel slice has no code
   signature at all. macOS Gatekeeper will fight the user, which matches the
   "runs weirdly" reports.
3. **A torrent player runs WebTorrent inside a chrome-privileged page** and uses
   raw TCP/UDP sockets that bypass the browser proxy unless a guard stops them.
   Torrent metadata comes from untrusted peers and is parsed in that context.

No hidden second telemetry system, no obfuscated payload, no evidence of
credential theft, and no silent downloads were found in the reviewed code.
The problem is not a secret backdoor; it is an unsigned, unauditable build with
a data ping that its own policy describes incorrectly.

## Provenance

| | Lolifox | Mullvad 15.0.26 |
| --- | --- | --- |
| Gecko | 140.17.0 | 140.17.0 |
| Source repo | `tpo/applications/mullvad-browser` | same |
| Source stamp | `e92326e301bab623d6f77be32febf0f0b47fff36` | `fc8c702be19b8fc360f313fa8bdb005984385bdf` |
| Update server | `lolifox.app` | `cdn.mullvad.net` |
| Code signature | none | Developer ID + notarization |

- No public source repository was found. Builds are attachments on the
  Smolfox Patreon; the site calls the project "community funded".
- Public downloads are paused. `https://lolifox.app/api/v1/downloads/available`
  returns `"downloadsEnabled": false` (checked 2026-12-13).
- The archive item's own description: "The worst web browser to ever exist,
  forked off of Mullvad browser and made by presumably a horrible person.
  Archived just in case they get exposed in like a year."

The `e92326e` source stamp is not the commit of Mullvad 15.0.26, but the
`application.ini` version is identical. So this is a patched tree near that
release, not a byte-for-byte rebuild.

## What is unchanged

- `001-base-profile.js` is byte-identical to Mullvad's. That file holds the
  hard privacy defaults: resistFingerprinting, letterboxing, first-party
  isolation, HTTPS-only, disabled prefetch, telemetry off.
- Bundled extensions: uBlock Origin 1.75.0 and NoScript 13.6.36.1984, same
  versions as Mullvad 15.0.26.
- Mullvad telemetry and crash-report switches remain off
  (`toolkit.telemetry.enabled`, `datareporting.*`, `app.normandy.enabled`,
  `app.shield.optoutstudies.enabled`, `browser.ping-centre.telemetry`).
- The Mullvad Browser Extension (VPN integration) was removed. That is
  expected for a fork.

## What changed

Only three preference files differ:

| File | Change |
| --- | --- |
| `000-mullvad-browser.js` | Homepage, support, update and feedback URLs point to `lolifox.app` |
| `firefox-branding.js` | Release/update URLs, startup page, `devtools.selfxss.count` 0 → 5 |
| `000z-lolifox.js` (new) | About 200 Lolifox preferences |
| `zz-lolifox.js` (new) | Alpha updates off, player libass on |

Additions:

- 191 files under `chrome/browser/content/browser/lolifox/` (UI, player,
  themes, vaults, dens, profiles, dictionary, WebTorrent, JASSUB/WASM libass).
- 20 modules under `modules/lolifox/`.
- Yomitan popup dictionary 26.8.24.0, disabled by default.
- New about pages: `about:lolifox-home`, `about:lolifox-setup`,
  `about:lolifox-theme`, `about:lolifox-vaults`.
- Search plugins for DuckDuckGo, Google, Bing, Startpage, Brave, Yahoo Japan,
  MyAnimeList, AniList, AniDB, Kitsu, Jisho, Weblio, and optional NSFW image
  boards (Danbooru, Gelbooru, Pixiv), all off by default.

Feature list from the code:

- **Themes** with a live editor; theme art can be searched on Danbooru.
  `LolifoxDanbooru.sys.mjs` calls `danbooru.donmai.us` and `cdn.donmai.us`,
  only from the theme editor.
- **Vaults**: cookie jars per site group.
- **Dens**: tab groups built on Firefox containers.
- **Burner tabs**: throwaway tabs that skip session store and history.
- **Profiles**: separate browser identities with their own folders.
- **Vertical tabs** and a minimal UI mode.
- **Torrent player**: WebTorrent engine, magnet handler, subtitles through
  libass compiled to WASM.
- **Setup wizard** on first run.

## Finding 1: the heartbeat sends an install ID

`modules/lolifox/LolifoxHeartbeat.sys.mjs`:

```js
body: JSON.stringify({
  installId: installId(),          // random UUID, stored in lolifox.installId
  platform: Services.appinfo.OS,
  version: Services.appinfo.version,
  channel: Services.appinfo.defaultUpdateChannel,
}),
```

- Runs from `LolifoxStartup.sys.mjs` on every start.
- Repeats every 12 hours (`12 * 60 * 60 * 1000`).
- Also fires on `update-check-finished`, `update-downloaded` and `idle-daily`.
- Pref `lolifox.heartbeat.enabled` defaults to `true`.
- The setup wizard shows "Count this install in lolifox.app active-user stats",
  and the checkbox is **checked** in the HTML.
- The endpoint answers `{"ok":true}`; a test POST with a fake ID returned 200.

The `/privacy` page says:

> "Your platform ... The UTC time of the ping. That is all. No install id, no
> account, no URLs, history, searches, cookies or settings."

That is wrong for this build: the code sends a persistent install ID, the
browser version, and the update channel. The ID lets the server link every
12-hour ping from one install into a timeline. There is no browsing data in the
payload, but a stable identifier is more than the policy admits.

## Finding 2: unsigned and not notarized

- `Lolifox.app/Contents` has no `_CodeSignature/` and no `CodeResources`.
- Mach-O slice check: arm64 slice has an embedded `LC_CODE_SIGNATURE`
  (likely ad-hoc), the x86_64 slice has none.
- The official Mullvad app has both files.
- With quarantine, Gatekeeper refuses unsigned apps; users must remove the
  quarantine flag (`xattr -dr com.apple.quarantine`) or use Open Anyway.
- Consequence: the integrity of the binary cannot be checked against a public
  build system. There is no source repo and no reproducible build.

## Finding 3: privileged torrent player

- `player.html` is a `chrome://` page (system principal) and loads
  `webtorrent/webtorrent.min.js` plus 10 player modules.
- `chrome-net.mjs` opens raw `nsISocketTransport` / `nsIUDPSocket` connections.
  The file itself explains that this bypasses HTTPS-only, CORS and the proxy.
- There is a guard: with a SOCKS proxy, TCP goes through SOCKS and UDP is
  refused; with an HTTP or unknown proxy, raw sockets are refused. The override
  pref `lolifox.torrent.allowDirectWithProxy` disables that protection.
- Risk: WebTorrent parses attacker-controlled torrent metadata and peer data
  inside a privileged page. A bug in that JS path runs with system privileges,
  not in a content sandbox. This is the largest new attack surface in the fork.

## Other observations

- `devtools.selfxss.count` is raised from 0 to 5, which switches off Firefox's
  paste protection in the web console. Small, but it weakens a deliberate
  self-XSS defence.
- First run goes through a local wizard (`about:lolifox-setup`); no remote
  content is needed.
- Auto-update is off in the alpha (`app.update.auto=false`,
  `app.update.background.enabled=false`). Manual update checks still point at
  `lolifox.app`. If auto-update is enabled later, updates are trusted from an
  unsigned app on an anonymous update server.
- Search suggestions, prefetch and telemetry stay off, matching Mullvad.
- The binary was not executed here. The heartbeat behaviour above is read from
  the shipped JavaScript; the endpoint was tested separately.

## Verdict

Lolifox is not malware in the usual sense. It keeps Mullvad's protection layer
and adds a lot of ordinary feature code. But it ships unsigned, without source,
with an anonymous update path, a privileged torrent engine, and a persistent
install-ID ping that its privacy page denies. Treat it as an experiment, not a
hardened daily browser. If you try it, remove the heartbeat
(`lolifox.heartbeat.enabled=false`), keep auto-update off, and do not open
magnet links from people you do not trust.

## How this was checked

1. Downloaded the archive DMG; SHA-256 above.
2. Unpacked with 7-Zip, read `Info.plist`, `application.ini`, `platform.ini`,
   `version.json`.
3. Extracted `omni.ja` and `browser/omni.ja`; compared preference files and
   the file tree against the official Mullvad Browser 15.0.26 DMG.
4. Read the new modules and about pages; searched for `fetch`, `XMLHttpRequest`,
   `nsISocketTransport`, `eval`, `loadSubScript`.
5. Checked the bundle for `_CodeSignature`/`CodeResources` and parsed the
   Mach-O slices for `LC_CODE_SIGNATURE`.
6. Compared extension manifests and versions.
7. Read `https://lolifox.app/privacy` and called the public heartbeat and
   downloads APIs.

Limits: static review only, no macOS run, no packet capture, no fuzzing of the
torrent engine, no audit of the patched Gecko binary itself.
