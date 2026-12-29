import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const config = {
    VITE_SUPABASE_URL: 'https://project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'test-public',
    DIFY_API_KEY: 'server-only-test-value',
}
const image = 'alice/1761234567890.jpg'
const request = (body = { image }, token = 'session') => new Request('https://example.test/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
})

async function setup({ env = config, auth = 200, workflow } = {}) {
    const { createAnalyzer } = await import('../server/analyze.js')
    const calls = []
    const handle = createAnalyzer(env, async (url, options) => {
        calls.push({ url, ...options })
        if (url === config.VITE_SUPABASE_URL + '/auth/v1/user') {
            return Response.json({ id: 'alice' }, { status: auth })
        }
        return workflow ? workflow() : Response.json({
            data: { outputs: { text: 'summary' }, internal: 'private' },
        })
    })
    return { handle, calls }
}

test('browser and proxy configuration never send the upstream credential', () => {
    for (const path of ['src/services/dify.js', 'vite.config.js', 'vercel.json']) {
        const code = readFileSync(path, 'utf8')
        assert.equal(/VITE_DIFY|\/dify-api|http:\/\/dify\./.test(code), false, path)
    }
    assert.match(readFileSync('src/services/dify.js', 'utf8'), /\/api\/analyze/)
})

test('session and server key go to separate, fixed HTTPS endpoints', async () => {
    const { handle, calls } = await setup()
    const res = await handle(request())
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await res.json(), { analysis: 'summary' })
    assert.equal(calls.length, 2)
    assert.equal(calls[0].headers.Authorization, 'Bearer session')
    assert.equal(calls[0].headers.apikey, config.VITE_SUPABASE_ANON_KEY)
    assert.equal(calls[1].url, 'https://dify.acesohealthy.com/v1/workflows/run')
    assert.equal(calls[1].headers.Authorization, 'Bearer ' + config.DIFY_API_KEY)
    assert.ok(calls.every(call => call.redirect === 'error'))
    const payload = JSON.parse(calls[1].body)
    assert.equal(payload.user, 'alice')
    assert.equal(payload.inputs.image[0].url,
        config.VITE_SUPABASE_URL + '/storage/v1/object/public/biz_images/' + image)
})

test('reject unsupported methods, untrusted origins, oversized and malformed input', async () => {
    const { handle, calls } = await setup()
    assert.equal((await handle(new Request('https://example.test/'))).status, 405)
    const crossSite = request()
    crossSite.headers.set('sec-fetch-site', 'cross-site')
    assert.equal((await handle(crossSite)).status, 403)
    const form = request()
    form.headers.set('content-type', 'text/plain')
    assert.equal((await handle(form)).status, 415)
    assert.equal((await handle(request({ image: 'x'.repeat(3000) }))).status, 413)
    for (const body of [null, {}, { image, user: 'other' }, { image: 'https://other.test/a.jpg' },
        { image: 'alice/../bob.png' }, { image: 'alice/1234567890123.html' }]) {
        assert.equal((await handle(request(body))).status, 400)
    }
    assert.equal(calls.length, 0)
})

test('anonymous, invalid and cross-account requests cannot run a workflow', async () => {
    const { handle, calls } = await setup()
    assert.equal((await handle(request({ image }, ''))).status, 401)
    assert.equal((await handle(request({ image: 'bob/1761234567890.png' }))).status, 403)
    assert.equal(calls.length, 1)
    const invalid = await setup({ auth: 401 })
    assert.equal((await invalid.handle(request())).status, 401)
    assert.equal(invalid.calls.length, 1)
})

test('a missing server secret disables analysis without using any browser fallback', async () => {
    const { handle, calls } = await setup({ env: { ...config, DIFY_API_KEY: '' } })
    assert.equal((await handle(request())).status, 503)
    assert.equal(calls.length, 0)
})

test('check service readiness before uploading a photo, without sending credentials', async () => {
    const head = new Request('https://example.test/api/analyze', { method: 'HEAD' })
    for (const [key, expected] of [['', 503], ['configured', 204]]) {
        const { handle, calls } = await setup({ env: { ...config, DIFY_API_KEY: key } })
        const result = await handle(head)
        assert.equal(result.status, expected)
        assert.equal(await result.text(), '')
        assert.equal(calls.length, 0)
    }
    const source = readFileSync('src/components/UploadModal.jsx', 'utf8')
    assert.match(source, /await ensureAnalysisAvailable\(\)[\s\S]+\.upload\(fileName, file\)/)
})

test('suppress upstream errors, empty outputs and reflected credentials', async () => {
    for (const workflow of [
        () => new Response(config.DIFY_API_KEY, { status: 500 }),
        () => { throw new Error(config.DIFY_API_KEY) },
        () => Response.json({ data: { outputs: {} } }),
        () => Response.json({ data: { outputs: { text: config.DIFY_API_KEY } } }),
    ]) {
        const { handle } = await setup({ workflow })
        const response = await handle(request())
        assert.equal(response.status, 502)
        assert.equal((await response.text()).includes(config.DIFY_API_KEY), false)
    }
})

test('throttle repeated work for the same verified user', async () => {
    const { handle, calls } = await setup()
    for (let n = 0; n < 6; n++) assert.equal((await handle(request())).status, 200)
    assert.equal((await handle(request())).status, 429)
    assert.equal(calls.filter(call => call.method === 'POST').length, 6)
})
