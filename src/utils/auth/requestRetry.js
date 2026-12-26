import { getActiveUserId, isActiveUser } from './sessionGuard.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Only retry token rejections, never ambiguous network failures on writes.
export async function requestWithRetry(request, auth, wait = sleep) {
  const owner = getActiveUserId();
  const delays = [1000, 2000, 4000];
  let refreshed = false;
  while (true) {
    if (!isActiveUser(owner)) throw new Error('Session changed.');
    const response = await request();
    if (!isActiveUser(owner)) throw new Error('Session changed.');
    if (!response.error) return response;
    if (auth.isClockSkewError(response.error)) {
      // Refreshing here would issue another token with a newer timestamp.
      if (!delays.length) throw new Error('Session verification is taking longer than expected. Please retry.');
      await wait(delays.shift());
    } else if (!refreshed && auth.isAuthenticationError(response.error)) {
      refreshed = true;
      await auth.refreshSessionOrThrow();
    } else {
      return response;
    }
  }
}
