import { getLocalDateString } from '../utils/streaks/dateUtils';
import { isActiveUser } from '../utils/auth/sessionGuard';

const key = userId => 'quitmark_checkins_pending_' + userId;
const running = new Map();

export function queuedCheckins(userId) {
  try {
    const rows = JSON.parse(localStorage.getItem(key(userId)) || '[]');
    return rows.filter(row => row.userId === userId);
  } catch {
    return [];
  }
}

function store(userId, rows) {
  localStorage.setItem(key(userId), JSON.stringify(rows));
  globalThis.window?.dispatchEvent(new Event('checkin-queue'));
}

export function queueCheckin(entry) {
  const rows = queuedCheckins(entry.userId);
  const previous = rows.find(row => row.habitId === entry.habitId && row.day === entry.day);
  store(entry.userId, [...rows.filter(row => row !== previous), {
    ...entry, original: previous ? previous.original : entry.original,
  }]);
}

export function withQueuedCheckins(userId, data, habitId) {
  let result = data;
  for (const row of queuedCheckins(userId)) {
    if (row.day !== getLocalDateString() || (habitId && row.habitId !== habitId)) continue;
    result = result.filter(item => item.habit_id !== row.habitId || item.check_in_date !== row.day);
    if (row.status !== 'pending') {
      result.unshift({habit_id:row.habitId, check_in_date:row.day, status:row.status, user_id:userId});
    }
  }
  return result;
}

// Serialize reconnect and manual edits for the same user and habit.
export function sendCheckin(entry, send) {
  const id = JSON.stringify([entry.userId, entry.habitId]);
  const task = (running.get(id) || Promise.resolve()).catch(() => {}).then(async () => {
    if (!isActiveUser(entry.userId) || entry.day !== getLocalDateString()) throw Error('Check-in expired.');
    const result = await send(entry);
    const rows = queuedCheckins(entry.userId);
    const remaining = rows.filter(row => row.habitId !== entry.habitId || row.day !== entry.day);
    if (remaining.length !== rows.length) store(entry.userId, remaining);
    return result;
  }).finally(() => {
    if (running.get(id) === task) running.delete(id);
  });
  running.set(id, task);
  return task;
}

export async function flushCheckins(userId, send, settle) {
  for (const row of queuedCheckins(userId)) {
    if (!isActiveUser(userId)) return;
    if (running.has(JSON.stringify([userId, row.habitId]))) continue;
    const rows = queuedCheckins(userId);
    if (!rows.some(item => item.habitId === row.habitId && item.day === row.day && item.status === row.status)) continue;
    if (row.day !== getLocalDateString()) {
      store(userId, rows.filter(item => item.habitId !== row.habitId || item.day !== row.day));
      settle(row, row.original, true);
      continue;
    }
    try {
      const saved = await sendCheckin(row, send);
      if (isActiveUser(userId)) settle(row, saved, false);
    } catch {
      // Keep unacknowledged changes visible and retry on reconnect or focus.
    }
  }
}
