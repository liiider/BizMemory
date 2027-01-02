import { projectUrl, publishableKey } from '../src/store/publicConfig.js'

const maxBytes = 2048
const imagePath = /^[a-z0-9-]{1,64}\/\d{13}\.(?:jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i

// Require a freshly configured server-only workflow; never fall back to a previous service.
function workflowEndpoint(value) {
    try {
        const base = new URL(value?.trim())
        if (base.protocol !== 'https:' || !base.hostname ||
            base.username || base.password || base.search || base.hash) return null
        const path = base.pathname.replace(/\/+$/, '')
        if (path && !path.endsWith('/v1')) return null
        base.pathname = (path || '/v1') + '/workflows/run'
        return base.href
    } catch {
        return null
    }
}

function reply(status, body = {}) {
    return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function readPayload(request) {
    if (!request.body) return null
    const reader = request.body.getReader()
    const chunks = []
    let size = 0
    while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxBytes) {
            await reader.cancel()
            throw new RangeError()
        }
        chunks.push(value)
    }
    return JSON.parse(await new Blob(chunks).text())
}

// Bound per-instance usage. A shared limit can also be applied at the edge.
function allowRequest(windows, userId) {
    const now = Date.now()
    const current = windows.get(userId)
    if (current && now < current.until) {
        if (current.count >= 6) return false
        current.count++
        return true
    }
    if (windows.size >= 2000) {
        for (const [id, entry] of windows) {
            if (entry.until <= now) windows.delete(id)
        }
        if (windows.size >= 2000) return false
    }
    windows.set(userId, { count: 1, until: now + 60_000 })
    return true
}

export function createAnalyzer(env, send = fetch) {
    const url = (env.VITE_SUPABASE_URL || projectUrl).replace(/\/$/, '')
    const apikey = env.VITE_SUPABASE_ANON_KEY || publishableKey
    const endpoint = workflowEndpoint(env.DIFY_BASE_URL)
    const key = env.DIFY_WORKFLOW_API_KEY?.trim()
    const configured = Boolean(endpoint && key && /^https:\/\/[a-z0-9.-]+$/i.test(url))
    const windows = new Map()

    return async function analyze(request) {
        if (request.method === 'HEAD') {
            return new Response(null, {
                status: configured ? 204 : 503,
                headers: { 'Cache-Control': 'no-store' },
            })
        }
        if (request.method !== 'POST') return reply(405)
        if (request.headers.get('sec-fetch-site') === 'cross-site') return reply(403)
        if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) return reply(415)
        const authorization = request.headers.get('authorization')
        if (!/^Bearer [\w.-]{1,8192}$/.test(authorization)) return reply(401)
        if (!configured) return reply(503)

        let body
        try {
            body = await readPayload(request)
        } catch (error) {
            return reply(error instanceof RangeError ? 413 : 400)
        }
        if (typeof body?.image !== 'string' || !imagePath.test(body.image) || Object.keys(body).length !== 1) {
            return reply(400)
        }

        try {
            const auth = await send(url + '/auth/v1/user', {
                headers: { apikey, Authorization: authorization },
                redirect: 'error',
                signal: AbortSignal.timeout(8000),
            })
            if (!auth.ok) return reply(auth.status >= 500 ? 502 : 401)
            const user = await auth.json()
            if (!user?.id || user.is_anonymous || body.image.split('/')[0] !== user.id) return reply(403)
            if (!allowRequest(windows, user.id)) return reply(429)

            const image = {
                type: 'image',
                transfer_method: 'remote_url',
                url: url + '/storage/v1/object/public/biz_images/' + body.image,
            }
            const result = await send(endpoint, {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
                body: JSON.stringify({ inputs: { image: [image] }, response_mode: 'blocking', user: user.id }),
                redirect: 'error',
                signal: AbortSignal.timeout(50_000),
            })
            if (!result.ok) return reply(502)
            const { data } = await result.json()
            const outputs = data?.outputs
            if (!outputs || !Object.keys(outputs).length || (data.status && data.status !== 'succeeded')) {
                return reply(502)
            }
            const output = outputs.text ?? outputs.result ?? outputs
            const analysis = typeof output === 'string' ? output : JSON.stringify(output)
            if (!analysis.trim() || analysis.includes(key)) return reply(502)
            return reply(200, { analysis })
        } catch {
            // Never return upstream response bodies, request headers or stack traces.
            return reply(502)
        }
    }
}
