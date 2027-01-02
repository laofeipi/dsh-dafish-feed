import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, name } from '../lib/index.js'

process.env.DSH_WALLPAPER_NO_PORT = '1' // 单测不真监听 5715，避免与运行中的宿主抢端口

// 选歌助手路由：用 DSH_WALLPAPER_PICK_FAKE 注入路径，不真弹对话框。
function fakeCtx() {
  const routes = []
  const ctx = {
    inject(deps, fn) { fn({ webServer: { register(r) { routes.push(r); return () => {} } }, effect(fn) { return fn() } }) },
  }
  return { ctx, routes }
}
function fakeRes() {
  const headers = {}
  let body = ''
  return {
    headers,
    get body() { return body },
    statusCode: 200,
    setHeader(k, v) { headers[k.toLowerCase()] = v },
    end(b) { body = b ?? '' },
  }
}
async function hit(route, url, env) {
  const prev = process.env.DSH_WALLPAPER_PICK_FAKE
  if (env === undefined) delete process.env.DSH_WALLPAPER_PICK_FAKE
  else process.env.DSH_WALLPAPER_PICK_FAKE = env
  const res = fakeRes()
  await route.handler({ method: 'GET', url, headers: {} }, res)
  if (prev === undefined) delete process.env.DSH_WALLPAPER_PICK_FAKE
  else process.env.DSH_WALLPAPER_PICK_FAKE = prev
  return res
}

test('pick 路由回 JSON 路径数组（fake 注入）', async () => {
  const { ctx, routes } = fakeCtx()
  apply(ctx)
  const route = routes.find((r) => r.path === '/x-wallpaper')
  const res = await hit(route, '/x-wallpaper/pick', '["C:\\\\music\\\\a.mp3","D:\\\\b.flac"]')
  assert.equal(res.statusCode, 200)
  const j = JSON.parse(res.body)
  assert.deepEqual(j.paths, ['C:\\music\\a.mp3', 'D:\\b.flac'])
  assert.match(res.headers['content-type'], /application\/json/)
})

test('pick.js 走 JSONP 回调包装', async () => {
  const { ctx, routes } = fakeCtx()
  apply(ctx)
  const route = routes.find((r) => r.path === '/x-wallpaper')
  const res = await hit(route, '/x-wallpaper/pick.js', '["C:/x.mp3"]')
  assert.match(res.headers['content-type'], /application\/javascript/)
  assert.ok(res.body.startsWith('window.__dshWallpaperPick&&window.__dshWallpaperPick('))
  assert.ok(res.body.includes('C:/x.mp3'))
})

test('pick 取消/空选择回空数组', async () => {
  const { ctx, routes } = fakeCtx()
  apply(ctx)
  const route = routes.find((r) => r.path === '/x-wallpaper')
  const res = await hit(route, '/x-wallpaper/pick', '[]')
  assert.deepEqual(JSON.parse(res.body).paths, [])
})

test('pick 坏 fake payload 不炸宿主', async () => {
  const { ctx, routes } = fakeCtx()
  apply(ctx)
  const route = routes.find((r) => r.path === '/x-wallpaper')
  const res = await hit(route, '/x-wallpaper/pick', '{not json')
  const j = JSON.parse(res.body)
  assert.deepEqual(j.paths, [])
  assert.ok(j.error)
})

test('feed 与 health 不受 pick 影响', async () => {
  const { ctx, routes } = fakeCtx()
  apply(ctx)
  const route = routes.find((r) => r.path === '/x-wallpaper')
  const res = await hit(route, '/x-wallpaper/health', undefined)
  const j = JSON.parse(res.body)
  assert.equal(j.ok, true)
  assert.equal(j.name, name)
  assert.equal(j.version, '0.10.0')
})