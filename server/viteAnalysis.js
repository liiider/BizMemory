import { loadEnv } from 'vite'
import { createAnalyzer } from './analyze.js'

export function analysisApi() {
    return {
        name: 'bizmemory-analysis',
        apply: 'serve',
        configureServer(server) {
            const { mode, envDir } = server.config
            const analyze = createAnalyzer(loadEnv(mode, envDir, ['DIFY_BASE_URL', 'DIFY_WORKFLOW_API_KEY', 'VITE_SUPABASE_']))
            server.middlewares.use('/api/analyze', async (req, res) => {
                try {
                    const request = new Request('http://localhost/api/analyze', {
                        method: req.method,
                        headers: req.headers,
                        body: req.method === 'POST' ? req : undefined,
                        duplex: 'half',
                    })
                    const response = await analyze(request)
                    res.writeHead(response.status, Object.fromEntries(response.headers))
                    res.end(await response.text())
                } catch {
                    res.writeHead(400, { 'Cache-Control': 'no-store' })
                    res.end()
                }
            })
        },
    }
}
