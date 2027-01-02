# Changelog

## 0.8.0
- 新增选歌助手：`GET /x-wallpaper/pick`（JSON）与 `/x-wallpaper/pick.js`（JSONP），loopback 口同样提供 `/pick`、`/pick.js`。
  收到请求才在本机弹 Windows 文件对话框（PowerShell STA + OpenFileDialog，多选音频），回 `{paths:[绝对路径]}`；
  取消/空选回 `[]`；180s 超时收掉；同一时刻只允许一个对话框；不写任何文件。
- 随包附带 `lib/pick-file.ps1`（files 增加 `lib/**/*.ps1`）。
- 测试：`DSH_WALLPAPER_PICK_FAKE` 注入路径供单测，不真弹对话框；新增 test/pick.test.mjs 5 条，全套 18/18。
- 壁纸侧配套（wallpaper v1.3）：拖拽即播、槽位接受 http(s) 直链、「选歌…」按钮经 JSONP 取路径进会话曲单。

All notable changes to `dsh-dafish-feed` (formerly `dsh-wallpaper-feed`; market name `laofeipi/dsh-dafish-feed`).
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow semver.

## [0.7.0] - 2027-01-01

### Changed
- **Package renamed** `dsh-wallpaper-feed` → `dsh-dafish-feed` so market name, package name and
  settings display name all read `dafish-feed`. Bundle patch row id is `dafish-feed`.
- Health endpoints report version 0.7.0.

### Migration (existing profiles)
- Install the new tarball (`pnpm add <dsh-dafish-feed-0.7.0.tgz>`), then in the profile manifest
  replace the `dsh.profile.bundles` entry and the `cordis.patch.yml` row **in the same batch**:
  `dsh-wallpaper-feed` → `dsh-dafish-feed`, row id `wallpaper-feed` → `dafish-feed`.
  Hot-reload via `set_plugin include:dafish-feed` off→on; remove the old dependency afterwards.
- Rollback: `pnpm add <dsh-wallpaper-feed-0.6.0.tgz>` and swap both names back.
- Feed contract unchanged: port 5715, `/feed`, `/feed.js`, `/health`; GUI port `/x-wallpaper/*`.
  Wallpaper clients need no change.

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
