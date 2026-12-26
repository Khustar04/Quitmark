import test from 'node:test';
import assert from 'node:assert/strict';
import { isClockSkewError, isAuthenticationError } from '../src/services/authService.js';
import { requestWithRetry } from '../src/utils/auth/requestRetry.js';
import { setActiveUserId } from '../src/utils/auth/sessionGuard.js';

const future = { error: { code: 'PGRST303', message: 'JWT issued at future' } };
const expired = { error: { code: 'PGRST303', message: 'JWT expired' } };
const auth = { isClockSkewError, isAuthenticationError, refreshSessionOrThrow: assert.fail };

test('fresh login token is reused after temporary rejection', async () => {
  let calls = 0;
  const result = await requestWithRetry(() => ++calls === 1 ? future : { data: 42 }, auth, async () => {});
  assert.equal(result.data, 42);
  assert.equal(calls, 2);
});

test('persistent future JWT stops with a retryable error without refreshing', async () => {
  const delays = [];
  await assert.rejects(requestWithRetry(() => future, auth, ms => delays.push(ms)), /retry/i);
  assert.deepEqual(delays, [1000, 2000, 4000]);
});

test('expired JWT gets only one refresh even if the next request fails', async () => {
  let count = 0;
  const result = await requestWithRetry(() => expired, {
    ...auth, refreshSessionOrThrow: async () => { count++; },
  });
  assert.equal(count, 1);
  assert.equal(result, expired);
});

test('account switch prevents replaying a pending request', async () => {
  let calls = 0;
  setActiveUserId('first');
  try {
    await assert.rejects(requestWithRetry(() => {
      calls++;
      return future;
    }, auth, () => setActiveUserId('second')), /Session changed/);
    assert.equal(calls, 1);
  } finally {
    setActiveUserId(null);
  }
});

test('offline writes are returned to the queue without automatic replay', async () => {
  const offline = { status: 0, error: { message: 'Failed to fetch' } };
  let calls = 0;
  assert.equal(await requestWithRetry(() => { calls++; return offline; }, auth), offline);
  assert.equal(calls, 1);
});
