import { createClient } from '@supabase/supabase-js';
import { createRecovery, readRecoveryLink } from '../utils/auth/passwordRecovery';

const getEnv = (key) => {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
    return import.meta.env[key];
  }
  if (typeof globalThis !== 'undefined' && globalThis.process?.env?.[key]) {
    return globalThis.process.env[key];
  }
  return undefined;
};

const supabaseUrl = getEnv('SUPABASE_URL') || (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.SUPABASE_URL : undefined);
const supabasePublishableKey = getEnv('SUPABASE_PUBLISHABLE_KEY') || (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.SUPABASE_PUBLISHABLE_KEY : undefined);

if (!supabaseUrl || !supabasePublishableKey) {
  console.warn(
    '[Quitmark] Supabase environment variables are missing. Please set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in your .env file.'
  );
}

const recoveryLink = typeof window === 'undefined' ? null : readRecoveryLink(window.location.href);
if (recoveryLink) {
  window.history.replaceState(null, '', '/reset-password');
}
if (typeof window !== 'undefined') {
  // A second email opened in this tab may change only the URL fragment.
  window.addEventListener('hashchange', () => {
    if (window.location.hash && readRecoveryLink(window.location.href)) window.location.reload();
  });
}

// Keep the email session out of the app's localStorage and cross-tab auth events.
function recoveryAuth() {
  if (!supabaseUrl || !supabasePublishableKey || !recoveryLink || recoveryLink.error) return null;
  const auth = {
    storageKey: 'quitmark-recovery',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  };
  if (recoveryLink.code) {
    // Legacy PKCE links need the issuing browser's verifier, never its login session.
    const key = 'sb-' + new URL(supabaseUrl).hostname.split('.')[0] + '-auth-token-code-verifier';
    const verifier = window.localStorage.getItem(key);
    const memory = new Map();
    if (verifier?.includes('/recovery')) memory.set(auth.storageKey + '-code-verifier', verifier);
    auth.flowType = 'pkce';
    auth.persistSession = true;
    auth.storage = {
      getItem: name => memory.get(name) ?? null,
      setItem: (name, value) => { memory.set(name, value); },
      removeItem: name => { memory.delete(name); },
    };
  }
  return createClient(supabaseUrl, supabasePublishableKey, { auth }).auth;
}

export const passwordRecovery = createRecovery(recoveryLink, recoveryAuth());

// Client initialization - safe fallback if env variables are not yet configured
export const supabase =
  supabaseUrl && supabasePublishableKey
    ? createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storage: typeof window !== 'undefined' ? window.localStorage : undefined,
        },
        global: {
          fetch: (url, options = {}) => {
            if (!String(url).includes('/rest/v1/') || !AbortSignal.timeout || !AbortSignal.any) {
              return fetch(url, options);
            }
            const timeout = AbortSignal.timeout(15000);
            const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
            return fetch(url, { ...options, signal });
          },
        },
      })
    : null;

export default supabase;
