import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(url && anonKey && url.startsWith('https://'));

export const supabase = createClient(
  isSupabaseConfigured ? url : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? anonKey : 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'thanpos-cloud-auth',
    },
    realtime: {
      params: { eventsPerSecond: 8 },
    },
    global: {
      headers: { 'x-application-name': 'thanpos-cloud' },
    },
  },
);

export const functionsUrl = isSupabaseConfigured ? `${url}/functions/v1` : '';
