import { createClient } from '@supabase/supabase-js'
import { projectUrl, publishableKey } from './publicConfig'

export const supabase = createClient(
    import.meta.env.VITE_SUPABASE_URL || projectUrl,
    import.meta.env.VITE_SUPABASE_ANON_KEY || publishableKey
)
