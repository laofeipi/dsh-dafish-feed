// 零依赖日程测试：加载插件前把 DSH_WALLPAPER_WS 指到临时工作区。
// 注意：--test-isolation=none 同进程下若 route.test 先加载过模块，本文件 env 不生效
// （已知跨文件限制）；默认逐文件独立进程跑是绿的。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ws = await mkdtemp(join(tmpdir(), 'wpfeed-sched-'))
await writeFile(join(ws, 'JOURNAL.md'), '# temp\n')
process.env.DSH_WALLPAPER_WS = ws
process.env.DSH_WALLPAPER_NO_PORT = '1'
const { apply } = await import('../lib/index.js')

function capture() {
  let route = null
  apply({
    inject: (_deps, fn) => fn({
      effect: (fn) => fn(),
      webServer: { register: (r) => { route = r; return () => {} } },
    }),
  })
  assert.ok(route, 'route registered')
  return route
}

function res() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { this.body = b ?? ''; this.ended = true },
  }
}

async function hit(route, method, url) {
  const r = res()
  await route.handler({ method, url }, r)
  return r
}

const dir = join(ws, '小鲸的房间', '工作', '日程')
await mkdir(dir, { recursive: true })
const file = join(dir, 'schedule.json')
const p = (n) => (n < 10 ? '0' + n : '' + n)
const d = new Date()
const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())

test('schedule 按 date 过滤、坏行跳过、按 start 排序', async () => {
  await writeFile(file, JSON.stringify([
    { label: '晚的事', start: '21:00', end: '22:00' },
    { label: '早的事', start: '09:00', end: '10:00', date: today },
    { label: '别日的事', start: '08:00', end: '09:00', date: '2000-01-01' },
    { label: '', start: '10:00' },
    { start: '11:00' },
    '坏行',
  ]))
  const r = await hit(capture(), 'GET', '/x-wallpaper/feed')
  const j = JSON.parse(r.body)
  assert.deepEqual(j.schedule.map((x) => x.label), ['早的事', '晚的事'])
})

test('日程文件缺失降级空数组，feed.js 仍 200', async () => {
  await unlink(file)
  const r = await hit(capture(), 'GET', '/x-wallpaper/feed.js')
  const pre = 'window.__dshWallpaperFeed&&window.__dshWallpaperFeed('
  const j = JSON.parse(r.body.slice(pre.length, -2))
  assert.deepEqual(j.schedule, [])
})
