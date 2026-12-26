import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecovery, passwordResetUrl, readRecoveryLink } from '../src/utils/auth/passwordRecovery.js';

const parse = path => readRecoveryLink('https://quitmark.vercel.app' + path);
const fragment = '#access_token=example&refresh_token=sample&type=recovery';
const user = { id: 'recipient' };
const session = { data: { session: { user } } };

test('web reset targets the site and native reset targets HTTPS instead of the WebView', () => {
  assert.equal(passwordResetUrl('https://localhost', true), 'https://quitmark.vercel.app/reset-password');
  assert.equal(passwordResetUrl('http://localhost:5173', false), 'http://localhost:5173/reset-password');
});

test('recovery works on the requested path, Site URL, or login redirect', () => {
  for (const path of ['/reset-password', '/', '/login', '/dashboard']) {
    assert.deepEqual(parse(path + fragment).tokens, { access_token: 'example', refresh_token: 'sample' });
  }
});

test('leave unrelated sign-in and confirmation callbacks alone', () => {
  for (const path of ['/login', '/dashboard?code=oauth', '/confirm-email#type=signup', '/#error=access_denied']) {
    assert.equal(parse(path), null);
  }
});

test('missing, partial, and non-recovery links cannot use a signed-in account', async () => {
  for (const path of ['/reset-password', '/reset-password#type=recovery&access_token=a',
    '/reset-password#type=signup&access_token=a&refresh_token=b']) {
    const flow = createRecovery(parse(path), { getSession: async () => session });
    await assert.rejects(flow.ready(), /latest/);
  }
});

test('expired links stay invalid even with an existing session', async () => {
  for (const separator of ['#', '?']) {
    const link = parse('/reset-password' + separator + 'error=access_denied&error_code=otp_expired');
    await assert.rejects(createRecovery(link, {}).ready(), /expired/);
  }
});

test('verify a token hash only once across repeated effects, then update and close the recovery session', async () => {
  const calls = [];
  const flow = createRecovery(parse('/login?type=recovery&token_hash=example'), {
    verifyOtp: async args => { calls.push(args); return session; },
    getUser: async () => ({ data: { user } }),
    updateUser: async args => { calls.push(args); return { data: { user } }; },
    signOut: async args => { calls.push(args); },
  });
  await Promise.all([flow.ready(), flow.ready()]);
  await flow.update('test-only');
  assert.deepEqual(calls, [{ type: 'recovery', token_hash: 'example' }, { password: 'test-only' }, { scope: 'local' }]);
  await assert.rejects(flow.update('retry'), /expired/);
});

test('a changed account cannot receive the password update', async () => {
  const flow = createRecovery(parse('/' + fragment), {
    setSession: async () => session,
    getUser: async () => ({ data: { user: { id: 'another' } } }),
    updateUser: () => assert.fail('wrong account'),
  });
  await assert.rejects(flow.update('test-only'), /verify/);
});

test('PKCE accepts only recovery exchanges', async () => {
  const link = parse('/reset-password?code=sample');
  await assert.rejects(createRecovery(link, { exchangeCodeForSession: async () => session }).ready(), /verify/);
  const flow = createRecovery(link, {
    exchangeCodeForSession: async () => ({ data: { ...session.data, redirectType: 'recovery' } }),
  });
  assert.equal(await flow.ready(), user.id);
});

test('network failures are distinct from expired links', async () => {
  const flow = createRecovery(parse('/' + fragment), {
    setSession: async () => { throw new TypeError('Failed to fetch'); },
  });
  await assert.rejects(flow.ready(), /connection/);
});
