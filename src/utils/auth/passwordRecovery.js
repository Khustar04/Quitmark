const invalidLink = 'Open the latest password reset link from your email, or request a new one.';
const expiredLink = 'This reset link has expired or was already used. Request a new link.';

export function passwordResetUrl(origin, native) {
  return new URL('/reset-password', native ? 'https://quitmark.vercel.app' : origin).href;
}

// Read the callback before the regular Supabase client can consume the fragment.
// A recovery redirect can land on the Site URL when the target isn't allowlisted.
export function readRecoveryLink(url) {
  const { pathname, searchParams, hash } = new URL(url);
  const fragment = new URLSearchParams(hash.slice(1));
  const param = key => fragment.get(key) || searchParams.get(key);
  const type = param('type');
  const error = param('error_code') || param('error');
  const isReset = pathname.replace(/\/$/, '') === '/reset-password';
  if (!isReset && type !== 'recovery') return null;
  if (type && type !== 'recovery') return { error: invalidLink };
  if (error) return { error: error === 'otp_expired' ? expiredLink : invalidLink };

  if (param('token_hash')) return { tokenHash: param('token_hash') };
  if (param('code')) return { code: param('code') };
  const access_token = fragment.get('access_token');
  const refresh_token = fragment.get('refresh_token');
  if (type === 'recovery' && access_token && refresh_token) {
    return { tokens: { access_token, refresh_token } };
  }
  return { error: invalidLink };
}

export function recoveryMessage(error) {
  if (error?.code === 'otp_expired' || error?.code === 'session_expired') return expiredLink;
  if (error?.code === 'same_password') return 'Choose a password different from your current password.';
  if (error?.code === 'weak_password') return 'Choose a stronger password and try again.';
  if (error?.status === 429) return 'Too many attempts. Please wait before trying again.';
  if (error?.status >= 500 || /fetch|network|timeout/i.test(error?.message || '')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return 'Could not verify this password reset. Please request a new link.';
}

// Share one verification across StrictMode effect replays. Never fall back to
// a regular signed-in account, even when the callback is missing or rejected.
export function createRecovery(link, auth) {
  let verification;
  let finished = false;
  async function verify() {
    if (!link || link.error) throw new Error(link?.error || invalidLink);
    if (!auth) throw new Error('Password reset is unavailable. Please contact support.');
    try {
      let result;
      if (link.tokenHash) {
        result = await auth.verifyOtp({ type: 'recovery', token_hash: link.tokenHash });
      } else if (link.code) {
        result = await auth.exchangeCodeForSession(link.code);
      } else {
        result = await auth.setSession(link.tokens);
      }
      if (result.error) throw result.error;
      if (link.code && result.data.redirectType !== 'recovery') throw new Error();
      const id = result.data.session?.user?.id;
      if (!id) throw new Error();
      return id;
    } catch (error) {
      if (link.code && /verifier/i.test(error.message || '')) {
        throw new Error('This link could not be verified in this browser. Open the latest reset email on the device and browser where you requested it, or request a new link here.', { cause: error });
      }
      throw new Error(recoveryMessage(error), { cause: error });
    }
  }
  function ready() {
    if (finished) return Promise.reject(new Error(expiredLink));
    return verification ??= verify();
  }
  return {
    ready,
    async update(password) {
      const id = await ready();
      try {
        const { data, error } = await auth.getUser();
        if (error) throw error;
        if (data.user?.id !== id) throw new Error('Recovery account changed');
        const updated = await auth.updateUser({ password });
        if (updated.error) throw updated.error;
        if (updated.data.user?.id !== id) throw new Error('Unexpected account');
      } catch (error) {
        throw new Error(recoveryMessage(error), { cause: error });
      }
      finished = true;
      // A cleanup failure must not report a successful password change as failed.
      await auth.signOut({ scope: 'local' }).catch(() => {});
    },
  };
}
