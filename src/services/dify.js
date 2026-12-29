import { supabase } from '../store/supabaseClient'

export async function ensureAnalysisAvailable() {
    const response = await fetch('/api/analyze', { method: 'HEAD', cache: 'no-store', redirect: 'error' })
    if (response.status !== 204) throw new Error('图片分析服务暂不可用，图片未上传。')
}

export async function analyzeImage(image) {
    const { data, error } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (error || !token) throw new Error('请重新登录后再试。')

    const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ image }),
        redirect: 'error',
    })
    if (response.status === 401) throw new Error('登录已过期，请重新登录。')
    if (response.status === 429) throw new Error('分析次数过多，请稍后再试。')
    if (response.status === 503) throw new Error('图片分析服务暂未启用。')
    if (!response.ok) throw new Error('图片分析失败，请稍后再试。')
    return response.json()
}
