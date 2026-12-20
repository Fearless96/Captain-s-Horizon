# Captain's Horizon

A world-spanning boating simulator: cruise lines, cargo, fishing and pleasure boating on the real world map, with 250 vessel types, sea currents, weather, breakdowns, a coastguard, missions, and save games.

## Download

Get `CaptainsHorizon-win64.zip` from the [latest release](../../releases/latest), unzip it, and run `CaptainsHorizon\CaptainsHorizon.exe`.

Installed copies update themselves: at start-up the game checks the latest release and, when there is a newer version, downloads the new game files and offers a restart.

## How updates are published

Every push to `main` runs `.github/workflows/release.yml`, which builds the game, packages the Windows zip and publishes a new release (`v<major>.<minor>.<run number>`).

## Building locally

```bash
npm ci
npm run build          # app/game.bundle.js + app/version.json; open app/index.html in a browser
npm run package:win    # dist/CaptainsHorizon-win64.zip (needs curl, unzip, zip)
```

See `README.txt` for the controls.
