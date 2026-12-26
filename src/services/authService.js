import { requestWithRetry } from '../utils/auth/requestRetry.js';
import supabase from '../lib/supabase';
import { passwordResetUrl } from '../utils/auth/passwordRecovery';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

/**
 * Translates raw technical Supabase errors into clean, user-friendly messages.
 */
export const getFriendlyAuthErrorMessage = (error) => {
  if (!error) return 'An unexpected error occurred. Please try again.';

  // Only show the clock-skew message when we can confirm real drift.
  // isClockSkewError still returns true for PGRST303/"future" body text,
  // but that can be a stale token from a previous session — the actual
  // clock-skew UI banner requires measured drift ≥5s. For user-facing
  // error strings, fall through to the generic session error instead.
  if (isClockSkewError(error)) {
    return 'Your session could not be verified. Please try logging in again. If this keeps happening, check that your system Date & Time is set to automatic.';
  }

  const message = (error.message || error.toString() || '').toLowerCase();

  if (message.includes('invalid login credentials') || message.includes('invalid credentials')) {
    return 'Invalid email or password.';
  }

  if (message.includes('user already registered') || message.includes('already exists')) {
    return 'This email is already registered. Try logging in.';
  }

  if (message.includes('password should be at least 6 characters') || message.includes('weak password')) {
    return 'Password must be at least 6 characters long.';
  }

  if (message.includes('invalid format') || message.includes('valid email')) {
    return 'Please enter a valid email address.';
  }

  if (message.includes('email not confirmed')) {
    return 'Please check your inbox to confirm your email before logging in.';
  }

  if (message.includes('provider is not enabled') || message.includes('unsupported provider')) {
    return 'Google authentication is not enabled in your Supabase project. Please configure Google provider credentials in Supabase Dashboard (Authentication > Providers).';
  }

  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Network connection error. Please check your internet connection.';
  }

  console.error('[Quitmark] Authentication request failed:', error);
  return 'Something went wrong. Please try again.';
};

/**
 * Checks if the Supabase client is initialized with environment variables.
 */
const ensureClient = () => {
  if (!supabase) {
    throw new Error(
      'Supabase environment variables are missing. Please configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in your .env file.'
    );
  }
};

/**
 * Helper to add a timeout to a promise.
 */
const withTimeout = (promise, ms = 15000) => {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(
      () => reject(new Error('Request timed out. Please check your connection and retry.')),
      ms
    );

    promise.then(resolve, reject).finally(() => clearTimeout(timeoutId));
  });
};

const pendingAuthRequests = new Map();

/**
 * Measures the actual clock drift against the Supabase server before dispatching
 * the clock-skew UI event. Only fires when the measured drift confirms the local
 * clock is genuinely ≥5 seconds ahead, preventing false positives from stale JWTs.
 */
export const notifyClockSkewDetected = async () => {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;

  try {
    // Make a lightweight HEAD request to measure real drift from the Date header
    const res = await fetch(
      `${supabase?.supabaseUrl || ''}/rest/v1/`,
      { method: 'HEAD', headers: { apikey: supabase?.supabaseKey || '' } }
    ).catch(() => null);

    const serverDateHeader = res?.headers?.get('date');
    const serverTimeMs = serverDateHeader ? new Date(serverDateHeader).getTime() : 0;
    const driftMs = serverTimeMs ? Date.now() - serverTimeMs : 0;

    if (driftMs > 5000) {
      window.dispatchEvent(
        new CustomEvent('quitmark:clock-skew', {
          detail: {
            driftMs,
            driftSeconds: Math.round(driftMs / 1000),
            serverDate: serverDateHeader,
          },
        })
      );
    }
  } catch {
    // If the measurement request fails, don't show a false banner
  }
};

/**
 * Detects if an error is caused by system clock skew / drift
 * ("JWT issued at future", PostgREST PGRST303).
 */
export const isClockSkewError = (error) => {
  if (!error) return false;
  const code = error?.code || '';
  if (code === 'PGRST303' && /expired/i.test(error.message)) return false;

  const message = (error?.message || error?.toString?.() || '').toLowerCase();
  const description = (error?.error_description || error?.description || '').toLowerCase();
  const details = (error?.details || '').toLowerCase();
  const hint = (error?.hint || '').toLowerCase();

  return (
    code === 'PGRST303' ||
    message.includes('jwt issued at future') ||
    message.includes('issued at future') ||
    message.includes('issued in the future') ||
    (message.includes('future') && message.includes('jwt')) ||
    description.includes('jwt issued at future') ||
    description.includes('issued at future') ||
    details.includes('future') ||
    hint.includes('future')
  );
};

/**
 * Returns true only for errors caused by a rejected or expired access token.
 * Clock skew errors ("JWT issued at future") return false because refreshing immediately
 * does not fix clock skew and can cause false logouts.
 */
export const isAuthenticationError = (error) => {
  if (!error || isClockSkewError(error)) return false;

  const status = Number(error?.status);
  const message = (error?.message || error?.toString?.() || '').toLowerCase();
  return status === 401 ||
    message.includes('jwt expired') ||
    message.includes('invalid jwt') ||
    message.includes('invalid token') ||
    message.includes('unauthorized') ||
    message.includes('authentication is required');
};

// Supabase emits SIGNED_OUT for invalid sessions. Temporary transport
// failures must not clear this or other projects' local sessions.
export const refreshSessionOrThrow = () => runSingleAuthRequest('refresh', async () => {
  ensureClient();
  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data?.session?.user) throw new Error('Unable to refresh your session. Please retry.');
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('quitmark:session-recovered'));
  return data.session;
});

export const requestWithSession = request =>
  requestWithRetry(request, { isClockSkewError, isAuthenticationError, refreshSessionOrThrow });

const runSingleAuthRequest = (key, request) => {
  let pending = pendingAuthRequests.get(key);

  if (!pending) {
    pending = Promise.resolve()
      .then(request)
      .finally(() => pendingAuthRequests.delete(key));
    pendingAuthRequests.set(key, pending);
  }

  return withTimeout(pending);
};

/**
 * Signs up a user using email and password.
 */
export const signUpWithEmail = async (email, password) => {
  ensureClient();
  const redirectUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/confirm-email`
      : '/confirm-email';

  const { data, error } = await runSingleAuthRequest(
    `signup:${email.trim().toLowerCase()}`,
    () => supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
      },
    })
  );

  if (error) {
    throw new Error(getFriendlyAuthErrorMessage(error));
  }

  return data;
};

/**
 * Signs in a user using email and password.
 */
export const signInWithEmail = async (email, password) => {
  ensureClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw new Error(getFriendlyAuthErrorMessage(error));
  }

  return data;
};

/**
 * Initiates Google OAuth sign-in with an environment-aware redirect URL.
 */
export const signInWithGoogle = async () => {
  ensureClient();
  const isNative = Capacitor.isNativePlatform();
  const redirectUrl = isNative
    ? 'com.quitmark.app://auth/callback'
    : typeof window !== 'undefined'
      ? `${window.location.origin}/dashboard`
      : '/dashboard';

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectUrl,
      skipBrowserRedirect: isNative,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error) {
    throw new Error(getFriendlyAuthErrorMessage(error));
  }

  if (isNative && data?.url) {
    await Browser.open({ url: data.url });
  }

  return data;
};

/**
 * Signs out the current user and clears session.
 */
export const signOut = async () => {
  ensureClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(getFriendlyAuthErrorMessage(error));
  }
};

export const onAuthStateChange = (callback) => {
  if (!supabase) {
    return { data: { subscription: { unsubscribe: () => {} } } };
  }
  return supabase.auth.onAuthStateChange(callback);
};

let lastSyncedTimezone = null;
let syncTimezonePromise = null;

export const clearCachedTimezone = () => {
  lastSyncedTimezone = null;
  syncTimezonePromise = null;
};

/**
 * Stores the browser's IANA time zone for server-side date calculations.
 * Features in-memory caching and in-flight deduplication to avoid redundant network round-trips.
 */
export const syncUserTimezone = async () => {
  if (!supabase || typeof Intl === 'undefined') return;

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!timeZone || lastSyncedTimezone === timeZone) return;

  if (syncTimezonePromise) {
    return syncTimezonePromise;
  }

  syncTimezonePromise = (async () => {
    try {
      const result = await requestWithSession(() => supabase.rpc('set_my_time_zone', {
        requested_time_zone: timeZone,
      }));
      if (!result.error) lastSyncedTimezone = timeZone;
    } catch {
      // Best effort. A later auth event can retry the sync.
    } finally {
      syncTimezonePromise = null;
    }
  })();

  return syncTimezonePromise;
};

/**
 * Sends a password reset email to the specified address.
 */
export const sendPasswordResetEmail = async (email) => {
  ensureClient();
  const redirectUrl = passwordResetUrl(window.location.origin, Capacitor.isNativePlatform());

  const { error } = await runSingleAuthRequest(
    `password-reset:${email.trim().toLowerCase()}`,
    () => supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectUrl,
    })
  );

  if (error) {
    throw new Error(getFriendlyAuthErrorMessage(error));
  }
};
