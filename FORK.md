# Fork: Camoufox, Helium, Lolifox and Tor + uBlock Origin

This fork of [privacytests](https://github.com/privacytests/privacytests) adds four
test targets:

| Browser key | Browser | Engine | Install |
| --- | --- | --- | --- |
| `camoufox` | Camoufox (upstream now ships `Camoucat.app`) | Firefox | GitHub release zip, unpacked by `desktop-install` |
| `helium` | Helium | Chromium | GitHub release DMG |
| `lolifox` | Lolifox | Firefox | Archive.org DMG (October 2026 build) |
| `tor-ublock` | Tor Browser with uBlock Origin | Firefox | Tor release DMG, plus a forced uBlock Origin policy |

## Run

From `scripts/`:

```
node desktop-install camoufox
node test --browser=camoufox --out=../camoufox.json

node desktop-install helium
node test --browser=helium --out=../helium.json

node desktop-install tor-ublock
node test --browser=tor-ublock --out=../tor-ublock.json

node desktop-install lolifox
node test --browser=lolifox --out=../lolifox.json
```

`run-batch` uses `desktop` browsers from `desktop-constants.js`, so the new keys
are included automatically. They are also in the `desktop-tests` and
`single-browser-test` workflow matrices.

## Published results

A real run (Firefox 153.9 on Linux, categories `main,misc,https`) is published at
<https://cramik.github.io/privacytests/>. To reproduce it:

```
docker build -t privacytests-linux -f .analysis/docker/Dockerfile .
docker run --rm -e CI=true -v "$PWD/artifacts:/out" privacytests-linux bash -lc \
  'Xvfb :99 & export DISPLAY=:99; sleep 2; cd /app/scripts; \
   node test --browser=firefox --categories=main,misc,https --hurry --out=/tmp/out.json; \
   cp /tmp/out.json /out/; cp /app/results/latest.html /out/'
```

`CI=true` skips the Chrome-based preview image. The DNS, device/screen/settings
fingerprint and tracking-cookie categories need macOS and are not part of this run.

## Notes and limits

- **Camoufox**: the current upstream zip contains `Camoucat.app` and the
  `camoucat` binary. The installer renames the bundle to `Camoufox.app` and the
  settings use `binaryName: 'camoucat'`.
- **Lolifox**: the official downloads are paused (December 2026). The installer
  uses the October 2026 macOS build archived at
  <https://archive.org/details/lolifox-oct26>. That build is unsigned and has no
  notarization, so macOS may need `xattr -dr com.apple.quarantine` on the app.
- **tor-ublock**: uBlock Origin is force-installed through
  `Contents/Resources/distribution/policies.json` inside a separate
  `Tor Browser uBlock.app` bundle. Plain `tor` runs stay unmodified. Tor Browser
  does not ship uBlock Origin, and the Tor Project discourages extra add-ons,
  because they can make a fingerprint unique. Read the results with that in mind.
- **Windows and Linux**: `scripts/desktop-linux.js` has commands for all four
  browsers. The paths are defaults and may need edits for your install location.
- uBlock Origin is already bundled in Camoufox builds.
