# dsh-wallpaper-feed (display name dafish-feed; market name laofeipi/dsh-dafish-feed)

Read-only local bridge between a DeepSeek Harness (DSH) instance and a Wallpaper Engine
web wallpaper ("Dafish · Deep-Sea Bridge"). Zero dependencies, anonymous routes, no writes.

## What it serves

- `GET /x-wallpaper/feed` on the DSH web port → `{v,ts,source,state,task,sessions,classes,schedule,countdowns}`
  - `state`: `work` when a session turn is open, else `slack`.
  - `task`: `{title,running,since}` from session caches, JOURNAL last heading as fallback.
  - `sessions`: last 3 cached sessions `{title,running,lastPromptAt}`.
  - `classes`: today's timetable `[{period,cls}]`; `schedule`: today's live agenda
    `[{label,start?,end?,state?}]`; `countdowns`: important dates `[{label,date}]` (v0.6.0+).
- `GET /x-wallpaper/feed.js` → JSONP wrapper (classic `<script>` GET carries no `Origin`,
  the only channel a cross-origin page can read through the host's same-origin guard).
  `<` in payloads is escaped to the unicode escape `\u003c` so titles cannot close the script tag.
- `GET /x-wallpaper/health` → `{ok,name,version}`. CORS `*`, `Cache-Control: no-store`, HEAD/OPTIONS supported.

## Extra loopback port for Wallpaper Engine (default 127.0.0.1:5715)

WE's CEF sends `Origin: null` from `file://` pages, which the host guard rejects with 403;
iframe navigation is blocked locally by CEF. The plugin therefore opens a second,
loopback-only HTTP port:

- `GET /feed.js` (JSONP), `GET /feed`, `GET /health`.
- No Origin check; a Referer gate instead: empty / `file://` / loopback referers pass, others 403.
- Read-only: any write method returns 405. Binds 127.0.0.1 only.
- Known residual risk (disclosed, accepted): an external page using
  `referrerpolicy=no-referrer` can still read the feed via JSONP. Exposure is limited to
  task/session titles, timetable and agenda labels — no credentials, no file contents beyond those.
- `DSH_WALLPAPER_PORT` changes the port; `DSH_WALLPAPER_NO_PORT=1` disables the listener entirely.

## Data sources (all read-only files)

1. `~/.dsh/storages/session_projcache/sessions/*.json` (newest 4 by mtime; open-turn detection).
2. Timetable JSON `week[today]`; agenda JSON filtered by today; countdowns JSON.
3. `JOURNAL.md` last heading as task-name fallback.

Missing/unreadable files degrade to null / empty arrays; the wallpaper falls back to static mode.
The workspace layout above is the author's; on other machines set `DSH_WALLPAPER_WS` to your
workspace root (and `DSH_WALLPAPER_SESSIONS` if your session cache lives elsewhere), otherwise
timetable/agenda/countdowns stay empty and the wallpaper shows its built-in fallbacks.

## Environment

- `DSH_WALLPAPER_WS` workspace root (default: parent of the plugin dir)
- `DSH_WALLPAPER_SESSIONS` session cache dir
- `DSH_WALLPAPER_PORT` loopback port (default 5715)
- `DSH_WALLPAPER_NO_PORT` set 1 to skip the loopback listener

## Tests / install / rollback

`node --test` — 13 zero-dependency node:test cases (JSONP wrapping, anonymous JSON,
OPTIONS/405/404, HEAD, agenda filter+sort, missing-agenda degradation, referer gate,
write-method rejection, countdowns bad-row skipping).

Install: add `"dsh-wallpaper-feed": "file:<path>/dsh-wallpaper-feed"` to the profile
`package.json` and list it in `dsh.profile.bundles`, or install from the DSH plugin market
once listed. Rollback: remove the entry and restart the host; routes disappear and the
wallpaper degrades to static mode.

Requires DSH >= 0.1.5 and Node >= 20. MIT licensed.
