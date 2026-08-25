import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase env vars. Copy .env.example to .env and fill in ' +
      'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from your Supabase project settings.',
  )
}

// Single shared client for the whole app. Supabase's realtime client
// multiplexes all channel subscriptions (broadcast + postgres_changes)
// over one websocket connection, so we only ever need one instance.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  realtime: {
    params: {
      // Caps how many broadcast/postgres_changes events per second this
      // client will process. Cursor broadcasts are already throttled on
      // the sender side (see useCursors), this is a second line of
      // defense against flooding the UI thread.
      eventsPerSecond: 20,
    },
  },
})
