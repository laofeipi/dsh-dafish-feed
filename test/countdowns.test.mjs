// 零依赖重要日期测试（v0.6.0 引入 / 壁纸 v1.2 R6；v0.7.0 起包名 dsh-dafish-feed）：临时工作区 + 假 ctx。
// 与 schedule.test 同样的跨文件限制：--test-isolation=none 同进程下 env 可能不生效，
// 默认逐文件独立进程跑是绿的。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ws = await mkdtemp(join(tmpdir(), 'wpfeed-count-'))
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

async function feedJson() {
  const r = res()
  await capture().handler({ method: 'GET', url: '/x-wallpaper/feed' }, r)
  return JSON.parse(r.body)
}

const dir = join(ws, '小鲸的房间', '工作', '日程')
await mkdir(dir, { recursive: true })
const file = join(dir, 'countdowns.json')

test('countdowns 坏行跳过、好行保留', async () => {
  await writeFile(file, JSON.stringify([
    { label: '元旦', date: '2027-01-01' },
    { label: '坏日期', date: '2027-1-1' },
    { label: '', date: '2027-02-06' },
    { date: '2027-02-06' },
    '坏行',
    { label: '春节', date: '2027-02-06' },
  ]))
  const j = await feedJson()
  assert.deepEqual(j.countdowns, [
    { label: '元旦', date: '2027-01-01' },
    { label: '春节', date: '2027-02-06' },
  ])
})

test('空数组是有效覆盖（壁纸显示暂无）', async () => {
  await writeFile(file, '[]')
  const j = await feedJson()
  assert.deepEqual(j.countdowns, [])
})

test('文件缺失 / 整体坏 → 字段缺省', async () => {
  await writeFile(file, '{ not an array')
  assert.ok(!('countdowns' in await feedJson()))
  await unlink(file)
  assert.ok(!('countdowns' in await feedJson()))
})
