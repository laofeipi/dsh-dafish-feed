// 5715 只读 loopback 口：Referer 闸门 + JSONP/JSON/health。
// 端口用 env 指到 5799，避免和宿主里真插件的 5715 抢。
process.env.DSH_WALLPAPER_PORT = '5799'
process.env.DSH_WALLPAPER_WS = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const { test } = await import('node:test')
const assert = await import('node:assert/strict')
const { apply } = await import('../lib/index.js')

function boot() {
  const disposers = []
  apply({
    inject(names, cb) {
      cb({
        effect(fn) { disposers.push(fn()) },
        webServer: { register() { return () => {} } },
      })
    },
  })
  return () => { for (const d of disposers) d?.() }
}

const BASE = 'http://127.0.0.1:5799'

test('file:// referer 的 JSONP 能读 feed', async () => {
  const stop = boot()
  try {
    const r = await fetch(BASE + '/feed.js', { headers: { Referer: 'file:///G:/x/index.html' } })
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type'), /application\/javascript/)
    const body = await r.text()
    assert.match(body, /window\.__dshWallpaperFeed&&window\.__dshWallpaperFeed\(/)
    assert.match(body, /"state":"/)
  } finally { stop() }
})

test('外部网站 referer 被 403，loopback 与空 referer 放行', async () => {
  const stop = boot()
  try {
    const evil = await fetch(BASE + '/feed', { headers: { Referer: 'https://evil.example/x' } })
    assert.equal(evil.status, 403)
    const loop = await fetch(BASE + '/feed', { headers: { Referer: 'http://127.0.0.1:8790/preview.html' } })
    assert.equal(loop.status, 200)
    const none = await fetch(BASE + '/health')
    assert.equal(none.status, 200)
    const j = await none.json()
    assert.equal(j.port, 5799)
  } finally { stop() }
})

test('写方法 405、未知路径 404', async () => {
  const stop = boot()
  try {
    const post = await fetch(BASE + '/feed', { method: 'POST' })
    assert.equal(post.status, 405)
    const nf = await fetch(BASE + '/nope')
    assert.equal(nf.status, 404)
  } finally { stop() }
})
