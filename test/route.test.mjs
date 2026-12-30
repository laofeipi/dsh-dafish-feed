// 零依赖路由测试：stub 掉 cordis ctx，捕获 register 的 handler 直接打请求。
import './env-no-port.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'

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

test('feed.js 是 JSONP：回调包裹、可解析、javascript 类型', async () => {
  const route = capture()
  const r = await hit(route, 'GET', '/x-wallpaper/feed.js')
  assert.equal(r.statusCode, 200)
  assert.match(r.headers['content-type'], /application\/javascript/)
  const pre = 'window.__dshWallpaperFeed&&window.__dshWallpaperFeed('
  assert.ok(r.body.startsWith(pre), 'callback prefix')
  assert.ok(r.body.endsWith(');'), 'callback suffix')
  const j = JSON.parse(r.body.slice(pre.length, -2))
  assert.equal(j.v, 1)
  assert.ok(['work', 'slack'].includes(j.state))
  assert.ok(!r.body.includes('</script'), 'no raw script close in payload')
})

test('feed 仍是匿名 JSON', async () => {
  const route = capture()
  assert.equal(route.auth, 'anonymous')
  const r = await hit(route, 'GET', '/x-wallpaper/feed')
  assert.match(r.headers['content-type'], /application\/json/)
  assert.equal(JSON.parse(r.body).v, 1)
})

test('OPTIONS 204、POST 405、未知路径 404', async () => {
  const route = capture()
  assert.equal((await hit(route, 'OPTIONS', '/x-wallpaper/feed')).statusCode, 204)
  assert.equal((await hit(route, 'POST', '/x-wallpaper/feed')).statusCode, 405)
  assert.equal((await hit(route, 'GET', '/x-wallpaper/nope')).statusCode, 404)
})

test('HEAD feed.js 只带头不帶体', async () => {
  const route = capture()
  const r = await hit(route, 'HEAD', '/x-wallpaper/feed.js')
  assert.equal(r.body, '')
  assert.ok(Number(r.headers['content-length']) > 0)
})