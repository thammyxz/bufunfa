import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createDemoClient } from './demo'

const DEMO = import.meta.env.VITE_DEMO === '1'
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? (DEMO ? 'https://demo.supabase.co' : undefined)
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = DEMO || Boolean(SUPABASE_URL && SUPABASE_KEY)

export const supabase: SupabaseClient = DEMO
  ? (createDemoClient() as unknown as SupabaseClient)
  : createClient(SUPABASE_URL ?? 'http://localhost', SUPABASE_KEY ?? 'missing', {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'financas-auth' },
    })

export const INGEST_URL = `${SUPABASE_URL ?? ''}/functions/v1/ingest`
