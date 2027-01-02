/* v0.10.0 本机音频代理：只读流式 + Range + 闸门同 feed。不弹对话框、不写文件。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../lib/index.js'

const dir = mkdtempSync(join(tmpdir(), 'dafish-audio-'))
const mp3 = join(dir, 'song.mp3')
const bytes = Buffer.from(Array.from({ length: 4096 }, (_, i) => i % 251))
writeFileSync(mp3, bytes)
writeFileSync(join(dir, 'note.txt'), 'not audio')

function fakeCtx() {
  const routes = []
  return {
    routes,
    inject(deps, fn) { fn({ effect: (f) => { f() }, webServer: { register: (r) => { routes.push(r); return () => {} } } }) },
  }
}
function reqRes(url, headers = {}) {
  const chunks = []
  const res = {
    statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { if (b) chunks.push(Buffer.from(b)); this.done = true },
    destroy() { this.done = true },
    write(b) { chunks.push(Buffer.from(b)) },
    on() {}, once() {}, emit() {},
  }
  /* createReadStream.pipe(res) 需要可写流接口：用最小.PassThrough 替代 */
  return { req: { url, method: headers.__method || 'GET', headers }, res, chunks }
}

test('audio proxy streams whole file with accept-ranges', async () => {
  const { PassThrough } = await import('node:stream')
  const ctx = fakeCtx()
  process.env.DSH_WALLPAPER_NO_PORT = '1'
  apply(ctx)
  const handler = ctx.routes[0].handler
  const sink = new PassThrough()
  const got = []
  sink.on('data', (d) => got.push(d))
  const res = {
    statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { if (b) got.push(Buffer.from(b)); this.done = true },
    destroy() { this.done = true },
    write(b) { got.push(Buffer.from(b)); return true },
    on(ev, fn) { sink.on(ev, fn); return this },
    once(ev, fn) { sink.once(ev, fn); return this },
    emit(ev, ...a) { return sink.emit(ev, ...a) },
    removeListener() { return this },
  }
  await handler({ url: '/x-wallpaper/audio?p=' + encodeURIComponent(mp3), method: 'GET', headers: {} }, res)
  await new Promise((r) => setTimeout(r, 120))
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['accept-ranges'], 'bytes')
  assert.equal(res.headers['content-type'], 'audio/mpeg')
  assert.equal(Buffer.concat(got).length, bytes.length)
  assert.ok(Buffer.concat(got).equals(bytes))
})

test('audio proxy honours Range with 206 and content-range', async () => {
  const { PassThrough } = await import('node:stream')
  const ctx = fakeCtx()
  apply(ctx)
  const handler = ctx.routes[0].handler
  const sink = new PassThrough()
  const got = []
  sink.on('data', (d) => got.push(d))
  const res = {
    statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { if (b) got.push(Buffer.from(b)); this.done = true },
    destroy() { this.done = true },
    write(b) { got.push(Buffer.from(b)); return true },
    on(ev, fn) { sink.on(ev, fn); return this },
    once(ev, fn) { sink.once(ev, fn); return this },
    emit(ev, ...a) { return sink.emit(ev, ...a) },
    removeListener() { return this },
  }
  await handler({ url: '/x-wallpaper/audio?p=' + encodeURIComponent(mp3), method: 'GET', headers: { range: 'bytes=100-199' } }, res)
  await new Promise((r) => setTimeout(r, 120))
  assert.equal(res.statusCode, 206)
  assert.equal(res.headers['content-range'], `bytes 100-199/${bytes.length}`)
  assert.equal(res.headers['content-length'], 100)
  assert.ok(Buffer.concat(got).equals(bytes.subarray(100, 200)))
})

test('audio proxy rejects non-audio extension, relative path, missing file', async () => {
  const ctx = fakeCtx()
  apply(ctx)
  const handler = ctx.routes[0].handler
  const mk = () => {
    const chunks = []
    return {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v },
      end(b) { if (b) chunks.push(Buffer.from(b)); this.done = true },
      destroy() { this.done = true },
      chunks,
    }
  }
  const a = mk()
  await handler({ url: '/x-wallpaper/audio?p=' + encodeURIComponent(join(dir, 'note.txt')), method: 'GET', headers: {} }, a)
  assert.equal(a.statusCode, 403)
  const b = mk()
  await handler({ url: '/x-wallpaper/audio?p=relative/song.mp3', method: 'GET', headers: {} }, b)
  assert.equal(b.statusCode, 400)
  const c = mk()
  await handler({ url: '/x-wallpaper/audio?p=' + encodeURIComponent(join(dir, 'nope.mp3')), method: 'GET', headers: {} }, c)
  assert.equal(c.statusCode, 404)
  const d = mk()
  await handler({ url: '/x-wallpaper/audio', method: 'GET', headers: {} }, d)
  assert.equal(d.statusCode, 400)
})

test('audio proxy HEAD reports length without body', async () => {
  const ctx = fakeCtx()
  apply(ctx)
  const handler = ctx.routes[0].handler
  const chunks = []
  const res = {
    statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(b) { if (b) chunks.push(Buffer.from(b)); this.done = true },
    destroy() { this.done = true },
  }
  await handler({ url: '/x-wallpaper/audio?p=' + encodeURIComponent(mp3), method: 'HEAD', headers: {} }, res)
  assert.equal(res.headers['content-length'], bytes.length)
  assert.equal(chunks.length, 0)
  rmSync(dir, { recursive: true, force: true })
})