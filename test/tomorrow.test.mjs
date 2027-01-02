// v0.9.0：feed 带明日课表/日程（壁纸晚八点切明日用）。临时工作区注入。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ws = await mkdtemp(join(tmpdir(), 'wpfeed-tmr-'))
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
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { this.body = b ?? ''; this.ended = true },
  }
}
async function feedOf(route) {
  const r = res()
  await route.handler({ method: 'GET', url: '/x-wallpaper/feed' }, r)
  return JSON.parse(r.body)
}
const p = (n) => (n < 10 ? '0' + n : '' + n)
const iso = (d) => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
const today = iso(new Date())
const tmr = new Date(Date.now() + 86400000)
const tomorrow = iso(tmr)
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const schedDir = join(ws, '小鲸的房间', '工作', '日程')
await mkdir(schedDir, { recursive: true })
await writeFile(join(schedDir, 'schedule.json'), JSON.stringify([
  { label: '今天的事', start: '09:00', date: today },
  { label: '明天的事', start: '08:00', date: tomorrow },
  { label: '每天的事', start: '07:00' },
]))
const ttDir = join(ws, '小鲸的房间', '工作', '课表')
await mkdir(ttDir, { recursive: true })
const week = {}
for (const k of DAYS) week[k] = [[1, k + '课']]
await writeFile(join(ttDir, 'timetable.json'), JSON.stringify({ week }))

test('feed 带 classesTomorrow/scheduleTomorrow 且按明日过滤', async () => {
  const f = await feedOf(capture())
  assert.deepEqual(f.classesTomorrow, [{ period: 1, cls: DAYS[tmr.getDay()] + '课' }])
  assert.deepEqual(f.classes, [{ period: 1, cls: DAYS[new Date().getDay()] + '课' }])
  const tLabels = f.scheduleTomorrow.map((x) => x.label)
  assert.ok(tLabels.includes('明天的事'), 'tomorrow item present')
  assert.ok(tLabels.includes('每天的事'), 'recurring present')
  assert.ok(!tLabels.includes('今天的事'), 'today-only excluded')
  const dLabels = f.schedule.map((x) => x.label)
  assert.ok(dLabels.includes('今天的事') && !dLabels.includes('明天的事'))
})
