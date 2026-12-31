# Changelog

All notable changes to `dsh-wallpaper-feed` (market name `laofeipi/dsh-dafish-feed`).
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow semver.

## [Unreleased]

### Changed
- User-visible name unified to `dafish-feed`: bundle patch row id and plugin `name` export
  (package name stays `dsh-wallpaper-feed`, market/repo name stays `laofeipi/dsh-dafish-feed`).
  Migration for existing profiles: swap the profile patch row id and the bundle insert id together.

## [0.6.0] - 2026-12-30

First public release (GitHub Release + prebuilt tarball; submitted to awesome-dsh-plugin).

### Added
- `feed.countdowns`: important-date countdowns read from `<workspace>/小鲸的房间/工作/日程/countdowns.json`
  (array of `{label, date}`); falls back to an empty list when the file is absent or malformed.
  Consumed by wallpaper v1.2 R6 so dates can be maintained by talking to DSH instead of editing wallpaper properties.
- `CHANGELOG.md`, `README.en.md`, `LICENSE` (MIT), 180px market icon; npm `files` now ships LICENSE and README.en.
- Package metadata: `repository`, `homepage`, `bugs`, `engines.dsh >= 0.1.5`.

### Changed
- Health endpoint and startup log report version 0.6.0.

### Security / boundaries (unchanged, restated for reviewers)
- Loopback-only listener on `127.0.0.1:5715`; Referer gate allows empty / `file://` / loopback and rejects the rest with 403.
- Read-only: no write routes, no tool registration, no secret forwarding; zero runtime dependencies, no install scripts.

### Tests
- `node --test`: 13/13 green (includes countdowns parsing, fallback and Referer-gate cases).

## Pre-public history (local-only iterations, not released)

- **0.5.0** — local iteration preceding the countdowns work; changes were tracked in the author's workspace
  journal rather than a public changelog. Never published.
- **0.4.0** — first working feed: loopback port 5715 with `/x-wallpaper/feed`, `/feed.js` (JSONP) and `/health`;
  Referer gate replacing Origin checks so `file://` Wallpaper Engine iframes can connect; state / recent sessions /
  today's classes / agenda fields; 10 tests. Exported once as a tarball for offline install on a second machine.
