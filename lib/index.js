// dsh (DeepSeek Harness) plugin: 大肥鱼壁纸的只读联动 feed。
// 命名导出，不要 `export default` —— dsh 的加载器优先取 default，会丢掉 inject。
//
// 只做一件事：GET /x-wallpaper/feed → JSON（匿名 + CORS *），供 Wallpaper Engine
// 网页壁纸轮询。全部数据来自本机文件的只读读取（A 层），不碰宿主内部 API：
//   1. 会话缓存 session_projcache/sessions/*.json：turnBoundary.openTurnStartSeq
//      非 null = 有回合开着 = 正在干活；title / lastPromptAt 作任务名与时间。
//   2. 课表 小鲸的房间/工作/课表/timetable.json：今天的节次与班级。
//   3. 日程 小鲸的房间/工作/日程/schedule.json：对话维护的活日程（按 date 过滤）。
//   4. JOURNAL.md 最后一个标题：会话缓存读不到时的任务名兜底。
// 任何读取失败都降级成 null / 空数组，绝不把宿主或壁纸搞挂。
import { existsSync, createReadStream } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join, extname } from 'node:path'

export const name = 'dafish-feed'
export const inject = ['webServer']

const PLUGIN_DIR = fileURLToPath(new URL('../', import.meta.url))
// pnpm 的 file: 目录依赖是拷贝进 node_modules 的，插件目录的上一级不一定是工作区：
// 依次试「插件上一级」与本机默认工作区，取第一个有 JOURNAL.md 的。
const WORKSPACE = process.env.DSH_WALLPAPER_WS || [
  join(PLUGIN_DIR, '..'),
  join(homedir(), 'Documents', 'deepseek-harness', 'default-workspace'),
].find((p) => existsSync(join(p, 'JOURNAL.md'))) || join(PLUGIN_DIR, '..')
const SESSION_DIR = process.env.DSH_WALLPAPER_SESSIONS
  || join(homedir(), '.dsh', 'storages', 'session_projcache', 'sessions')
const TIMETABLE = join(WORKSPACE, '小鲸的房间', '工作', '课表', 'timetable.json')
const SCHEDULE = join(WORKSPACE, '小鲸的房间', '工作', '日程', 'schedule.json')
const COUNTDOWNS = join(WORKSPACE, '小鲸的房间', '工作', '日程', 'countdowns.json')
const JOURNAL = join(WORKSPACE, 'JOURNAL.md')
const ROUTE = '/x-wallpaper'
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

// 会话缓存文件可能几 MB：按 mtime 缓存解析结果，只在文件变化时重读。
const sessionCache = new Map()

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function sessionSummary(file) {
  const info = await stat(file)
  const hit = sessionCache.get(file)
  if (hit && hit.mtime === info.mtimeMs) return hit.val
  let val = null
  try {
    const rec = (await readJson(file))?.record ?? {}
    const rows = rec.rows ?? {}
    val = {
      title: typeof rows.title?.val === 'string' ? rows.title.val : null,
      running: rows.turnBoundary?.val?.openTurnStartSeq != null,
      lastPromptAt: typeof rows.sessionListMetadata?.val?.lastPromptAt === 'number'
        ? rows.sessionListMetadata.val.lastPromptAt : null,
      mtime: info.mtimeMs,
    }
  } catch { /* 坏文件就当没有 */ }
  sessionCache.set(file, { mtime: info.mtimeMs, val })
  return val
}

async function sessions() {
  let names = []
  try {
    names = (await readdir(SESSION_DIR)).filter((n) => n.endsWith('.json'))
  } catch { return [] }
  const stamped = []
  for (const n of names) {
    const file = join(SESSION_DIR, n)
    try { stamped.push({ file, mtime: (await stat(file)).mtimeMs }) } catch { /* 忽略 */ }
  }
  stamped.sort((a, b) => b.mtime - a.mtime)
  const out = []
  for (const s of stamped.slice(0, 4)) {
    const v = await sessionSummary(s.file)
    if (v) out.push(v)
  }
  return out
}

async function classesFor(d) {
  try {
    const tt = await readJson(TIMETABLE)
    const key = DAYS[d.getDay()]
    const list = tt?.week?.[key]
    if (!Array.isArray(list)) return []
    return list.map((row) => ({ period: row[0], cls: row[1] }))
  } catch { return [] }
}
async function classesToday() { return classesFor(new Date()) }

async function journalTitle() {
  try {
    const text = await readFile(JOURNAL, 'utf8')
    const lines = text.split(/\r?\n/u)
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = /^#{2,4}\s+(.+)$/u.exec(lines[i])
      if (m) return m[1].trim()
    }
  } catch { /* 没有就空着 */ }
  return null
}

function todayISO() {
  const d = new Date()
  const p = (n) => (n < 10 ? '0' + n : '' + n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
function tomorrowISO() {
  const d = new Date(Date.now() + 86400000)
  const p = (n) => (n < 10 ? '0' + n : '' + n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

// 活日程：小鲸的房间/工作/日程/schedule.json，由对话代写维护。
// date 缺省=每天重复；date=YYYY-MM-DD 只在那天出现。坏行跳过，绝不抛。
async function scheduleFor(day) {
  let list
  try { list = await readJson(SCHEDULE) } catch { return [] }
  if (!Array.isArray(list)) return []
  const today = day
  const out = []
  for (const it of list) {
    if (!it || typeof it.label !== 'string' || !it.label) continue
    if (typeof it.date === 'string' && it.date !== today) continue
    const row = { label: it.label }
    if (typeof it.start === 'string') row.start = it.start
    if (typeof it.end === 'string') row.end = it.end
    if (typeof it.state === 'string') row.state = it.state
    out.push(row)
  }
  out.sort((a, b) => (a.start ?? '99:99').localeCompare(b.start ?? '99:99'))
  return out.slice(0, 20)
}
async function scheduleToday() { return scheduleFor(todayISO()) }

// 重要日期（v0.6.0 / 壁纸 v1.2 R6）：与活日程同目录、对话代写维护。
// 坏行跳过；文件缺失或整体不是数组 → 字段缺省（壁纸回退属性/内置表）。
async function countdownsField() {
  let list
  try { list = await readJson(COUNTDOWNS) } catch { return {} }
  if (!Array.isArray(list)) return {}
  const out = []
  for (const it of list) {
    if (!it || typeof it.label !== 'string' || !it.label) continue
    if (typeof it.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(it.date)) continue
    out.push({ label: it.label, date: it.date })
  }
  return { countdowns: out }
}

async function feed() {
  const list = await sessions()
  const running = list.find((s) => s.running) ?? null
  const newest = list[0] ?? null
  const title = running?.title ?? newest?.title ?? await journalTitle()
  const since = running?.lastPromptAt ?? newest?.lastPromptAt ?? null
  return {
    v: 1,
    ts: new Date().toISOString(),
    source: 'files',
    state: running ? 'work' : 'slack',
    task: {
      title,
      running: running !== null,
      since: since ? new Date(since).toISOString() : null,
    },
    sessions: list.slice(0, 3).map((s) => ({
      title: s.title,
      running: s.running,
      lastPromptAt: s.lastPromptAt ? new Date(s.lastPromptAt).toISOString() : null,
    })),
    classes: await classesToday(),
    schedule: await scheduleToday(),
    // v0.9.0：明日课表/日程，供壁纸「晚八点切明日」使用（本地钟算明天）
    classesTomorrow: await classesFor(new Date(Date.now() + 86400000)),
    scheduleTomorrow: await scheduleFor(tomorrowISO()),
    ...(await countdownsField()),
  }
}

// WE 的 CEF 从 file:// 发子资源会带 Origin: null，被宿主 5714 的同源守卫 403；
// iframe 导航也被 CEF 本地拦。所以插件另起一个只读 loopback 口（默认 5715），
// 不做 Origin 检查，改用 Referer 闸门：空 / file:// / loopback 放行，其余拒绝。
// 残留风险：no-referrer 的外部页面仍可用 JSONP 读到 feed（只含任务标题与课表），
// 已在 README 写明；不接受任何写操作。
const FEED_PORT = Number(process.env.DSH_WALLPAPER_PORT || 5715)
let lastPortReq = null

function refererAllowed(ref) {
  if (!ref) return true
  let u
  try { u = new URL(ref) } catch { return false }
  if (u.protocol === 'file:') return true
  const h = u.hostname.replace(/^\[|\]$/g, '')
  return h === '127.0.0.1' || h === 'localhost' || h === '::1'
}

// v0.8.0 选歌助手：壁纸点「选歌…」→ 本机弹 Windows 文件对话框（STA 线程），
// 把勾选的绝对路径回给壁纸。仅 loopback + Referer 闸内可达；对话框只读不写；
// 同一时刻只允许一个对话框；180s 无人理睬就收掉。测试用 DSH_WALLPAPER_PICK_FAKE 注入路径。
const PICK_PS1 = join(PLUGIN_DIR, 'lib', 'pick-file.ps1')
let pickPending = null
function runPick() {
  if (process.env.DSH_WALLPAPER_PICK_FAKE) {
    try { return Promise.resolve({ paths: JSON.parse(process.env.DSH_WALLPAPER_PICK_FAKE) }) }
    catch { return Promise.resolve({ paths: [], error: 'bad fake payload' }) }
  }
  if (pickPending) return pickPending
  pickPending = new Promise((resolve) => {
    let out = ''
    const child = spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', PICK_PS1], { windowsHide: true })
    const timer = setTimeout(() => { try { child.kill() } catch { /* 已退出 */ } }, 180000)
    child.stdout.on('data', (d) => { out += d })
    child.on('error', (e) => { clearTimeout(timer); pickPending = null; resolve({ paths: [], error: String(e?.message ?? e) }) })
    child.on('close', () => {
      clearTimeout(timer); pickPending = null
      try { resolve({ paths: JSON.parse(out.trim() || '[]') }) }
      catch { resolve({ paths: [], error: 'dialog output unreadable' }) }
    })
  })
  return pickPending
}
async function pickResponse(res, jsonp) {
  const json = JSON.stringify(await runPick()).replace(/</g, '\\u003c')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (jsonp) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
    res.end('window.__dshWallpaperPick&&window.__dshWallpaperPick(' + json + ');')
  } else {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(json)
  }
}

export function apply(ctx) {
  /* v0.10.0：本机音频代理。WE 的 CEF 不放行 file:// 子资源（选歌/槽位填绝对路径会静默回退内置），
     改由 loopback 口按 Range 流式读用户自己的音频文件；只读、不写、闸门同 feed。 */
  const AUDIO_EXT = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/opus' }
  const AUDIO_MAX = 200 * 1024 * 1024
  async function audioResponse(req, res) {
    const fail = (code, msg) => {
      res.statusCode = code
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: msg }))
    }
    const raw = new URL(req.url ?? '/', 'http://x').searchParams.get('p') || ''
    if (!raw || !/^(?:[a-zA-Z]:[\\/]|\/)/.test(raw)) return fail(400, 'absolute path required')
    const ext = extname(raw).toLowerCase()
    if (!AUDIO_EXT[ext]) return fail(403, 'audio extension only')
    let st
    try { st = await stat(raw) } catch { return fail(404, 'file not found') }
    if (!st.isFile() || st.size > AUDIO_MAX) return fail(403, 'not a regular audio file')
    res.setHeader('Content-Type', AUDIO_EXT[ext])
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'no-store')
    let start = 0, end = st.size - 1
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = parseInt(range[1], 10); end = range[2] ? Math.min(parseInt(range[2], 10), st.size - 1) : st.size - 1 }
      else { start = Math.max(0, st.size - parseInt(range[2], 10)); end = st.size - 1 }
      if (start > end || start >= st.size) {
        res.statusCode = 416
        res.setHeader('Content-Range', `bytes */${st.size}`)
        res.end()
        return
      }
      res.statusCode = 206
      res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`)
    }
    res.setHeader('Content-Length', end - start + 1)
    if (req.method === 'HEAD') { res.end(); return }
    const stream = createReadStream(raw, { start, end })
    stream.on('error', () => { res.destroy() })
    stream.pipe(res)
  }
  ctx.inject(['webServer'], (wctx) => {
    wctx.effect(() => {
      const unregister = wctx.webServer.register({
      kind: 'prefix',
      path: ROUTE,
      auth: 'anonymous',
      handler: async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.end()
          return
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405
          res.end()
          return
        }
        const rest = new URL(req.url ?? '/', 'http://x').pathname.slice(ROUTE.length)
        // JSONP 通道：经典 <script> GET 不带 Origin 头，能过宿主同源守卫；
        // 跨源页面（浏览器预览、WE 的 file://）fetch 会被守卫 403，只有这条路读得到。
        if (rest === '/feed.js') {
          const json = JSON.stringify(await feed()).replace(/</g, '\\u003c')
          const body = 'window.__dshWallpaperFeed&&window.__dshWallpaperFeed(' + json + ');'
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Content-Length', Buffer.byteLength(body))
          if (req.method === 'HEAD') { res.end(); return }
          res.end(body)
          return
        }
        if (rest === '/pick.js') { await pickResponse(res, true); return }
        if (rest === '/pick') { await pickResponse(res, false); return }
        if (rest === '/audio') { await audioResponse(req, res); return }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        try {
          if (rest === '/health') {
            res.end(JSON.stringify({ ok: true, name, version: '0.10.0', feedPort: FEED_PORT }))
            return
          }
          if (rest === '/feed' || rest === '' || rest === '/') {
            const body = JSON.stringify(await feed())
            res.setHeader('Content-Length', Buffer.byteLength(body))
            if (req.method === 'HEAD') { res.end(); return }
            res.end(body)
            return
          }
          res.statusCode = 404
          res.end(JSON.stringify({ error: 'not found' }))
        } catch (e) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(e?.message ?? e) }))
        }
      },
      })
      // 单测的假 ctx 也会走 apply；用 env 关掉真监听，避免测试进程挂着不退出。
      const server = process.env.DSH_WALLPAPER_NO_PORT ? null : createServer(async (req, res) => {
        const ref = req.headers.referer ?? null
        lastPortReq = { url: req.url, referer: ref, origin: req.headers.origin ?? null, at: new Date().toISOString() }
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Cache-Control', 'no-store')
        if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return }
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
        if (!refererAllowed(ref)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: 'referer not allowed' }))
          return
        }
        const path = new URL(req.url ?? '/', 'http://x').pathname
        try {
          if (path === '/feed.js') {
            const json = JSON.stringify(await feed()).replace(/</g, '\\u003c')
            const body = 'window.__dshWallpaperFeed&&window.__dshWallpaperFeed(' + json + ');'
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
            res.setHeader('X-Content-Type-Options', 'nosniff')
            res.end(body)
            return
          }
          if (path === '/pick.js') { await pickResponse(res, true); return }
          if (path === '/pick') { await pickResponse(res, false); return }
          if (path === '/audio') { await audioResponse(req, res); return }
          if (path === '/health') {
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ ok: true, name, version: '0.10.0', port: FEED_PORT, lastPortReq }))
            return
          }
          if (path === '/feed' || path === '/') {
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(await feed()))
            return
          }
          res.statusCode = 404
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: 'not found' }))
        } catch (e) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: String(e?.message ?? e) }))
        }
      })
      if (server) server.listen(FEED_PORT, '127.0.0.1')
      return () => { unregister?.(); if (server) { server.closeAllConnections?.(); server.close() } }
    }, 'dafish-feed: readonly feed route + loopback port')
  })
}
