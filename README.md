# NIMBUS

A retro CRT-terminal NEXRAD weather radar viewer for the desktop. Live radar
loops, severe weather alerts, SPC outlooks, storm-cell tracking, and local
storm reports — rendered in phosphor green (or amber, if you're that kind of
operator).

Built with Tauri 2, React 19, and MapLibre GL.

## Features

**Radar**
- Super-Resolution Base Reflectivity and Base Velocity for any WSR-88D site
- Hydrometeor Classification, Storm Total Precipitation, 1-Hour Precip
- CONUS mosaics: Base/Composite Reflectivity (QC), Enhanced Echo Tops, Precip Type
- Animated loop (5–20 frames, adjustable speed) with frame scrubbing; new
  scans appear automatically every few minutes
- Optional 25, 50, and 100 nautical mile range rings, with cursor distance and bearing from the selected radar
- Client-side dBZ noise filter — hide clear-air clutter below a chosen
  threshold (5–30 dBZ) without touching real echoes

**Severe weather**
- NWS warnings and watches (tornado, severe thunderstorm, flash flood,
  marine, extreme wind), polygon-rendered with a flashing tornado outline
- SPC Day 1 convective outlook and Mesoscale Convective Discussions
- SCIT storm-cell attributes: cell markers sized by VIL and colored by max
  dBZ, with TVS/meso/hail flags and 30-minute motion vectors. Select a moving cell to see its projected positions at 10, 20, and 30 minutes.
- Local Storm Reports with time, event type, and distance filters around the radar or home. Select a half-hour on the report timeline to see its reports on the map and in the list.
- mPING crowdsourced reports (requires OU API access for recent reports)

**Quality of life**
- Click **Inspect** and pick a map location, or use **At home**, to check covering alerts, the local Day 1 outlook, and nearby reports. With the map focused, press Enter to inspect its center.
- Settings: UI theme (green/amber/cyan/gray), font size, loop depth, noise
  filter, home location (manual or IP-detected, shown as ⌂ on the map)
- Station, product, layer toggles, and all settings persist across launches
- Nearest-radar auto-select on first launch

## Data sources

| Source | Used for |
| --- | --- |
| [NOAA NCEP GeoServer](https://opengeo.ncep.noaa.gov) | Radar tiles (WMS) — station products and CONUS mosaics |
| [NWS API](https://api.weather.gov) | Watches, warnings, advisories |
| [NOAA SPC](https://www.spc.noaa.gov) | Day 1 convective outlook, mesoscale discussions |
| [IEM, Iowa State](https://mesonet.agron.iastate.edu) | SCIT storm-cell attributes, local storm reports |
| [OU / NSSL mPING](https://mping.ou.edu) | Crowdsourced weather reports (API key required) |

US Government weather data (NWS, NOAA, SPC, NSSL) is in the public domain.
Basemap © [CARTO](https://carto.com/basemaps/).

## Getting started

Prerequisites:
- [Node.js](https://nodejs.org) 20.19+ (20.x) or 22.12+
- [Rust](https://rustup.rs) (stable) — required by Tauri
- Windows: WebView2 runtime (preinstalled on Windows 10/11)

```sh
npm install
npm test              # run regression tests
npm run tauri dev     # run the desktop app with hot reload
npm run tauri build   # build a release executable + installers
```

Release artifacts land in `src-tauri/target/release/` (bare executable) and
`src-tauri/target/release/bundle/` (NSIS/MSI installers).

### mPING (optional)

The desktop app reads the user's `NIMBUS_MPING_TOKEN` environment variable at
launch. Set it in the environment that starts Nimbus and restart the app. The
mPING map toggle appears when a key is configured. Rust sends the requests
directly to OU. The installer can be built once and used with different keys.

Nimbus requests reports from the past hour around the selected station. Use
a key whose license includes recent reports. OU's research access has a
48-hour delay. [OU API access and licenses](https://mping.ou.edu/api/license.html)

If you previously built an installer using `VITE_MPING_TOKEN`, remove that
setting and replace the key if the installer was distributed.

## Architecture notes

- **Frontend**: React 19 + Zustand stores, MapLibre GL for the map. Radar
  frames are WMS raster layers keyed by `product|station|timestamp` and
  diffed on refresh, so a loop update only fetches the newest scan.
- **Noise filter**: opengeo serves pre-colored tiles (no raw data band), so
  filtering happens client-side — a custom MapLibre tile protocol decodes
  each tile and maps pixel colors back to dBZ using the official legend ramp
  (`src/lib/reflectivityRamp.ts`, machine-generated from
  `styles/reflectivity.png`). Unrecognized colors are always kept visible.
- **Tauri shell**: Rust commands provide the bundled station list and a
  location fallback (`src-tauri/src/commands/`).
- **Sidecar** (`sidecar/main.py`): JSON-RPC scaffolding for a future NEXRAD
  Level II decode pipeline (custom color tables, all tilts, value-at-cursor).
  Not wired up or bundled yet.

## Disclaimer

Not for use as the sole source of weather information during
life-threatening situations. Always consult official NWS forecasts and your
local emergency management.
