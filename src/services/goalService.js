import { requestWithRetry } from '../utils/auth/requestRetry.js';
import { getLocalDateString } from '../utils/streaks/dateUtils';
import calculateCurrentStreak from '../utils/streaks/calculateCurrentStreak';

const STORAGE_PREFIX = 'quitmark_goals_';
let supabaseClientPromise;
let authHelpersPromise;

const getSupabaseClient = async () => {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('../lib/supabase')
      .then(({ default: client }) => client)
      .catch((error) => {
        console.warn('[Quitmark] Supabase client is unavailable for goals:', error);
        return null;
      });
  }
  return supabaseClientPromise;
};

const getAuthHelpers = async () => {
  if (!authHelpersPromise) {
    authHelpersPromise = import('./authService');
  }
  return authHelpersPromise;
};

const runWithSessionRefresh = async request => requestWithRetry(request, await getAuthHelpers());

const getStorageKey = (userId) => `${STORAGE_PREFIX}${userId}`;

export const readCachedGoals = userId => userId ? mergePending(userId, readRows(userId)) : [];
const readRows = (userId) => {
  if (!userId || typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(getStorageKey(userId)) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeCachedGoals = (userId, goals) => {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(goals));
  } catch (error) {
    console.warn('[Quitmark] Unable to update the offline goals cache:', error);
  }
};

const parseLocalDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
};

const makeGoalId = () =>
  `goal_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2)}`}`;

const normalizeGoal = (goal, userId, existingGoal) => {
  if (!goal?.name?.trim()) throw new Error('Goal name is required.');

  const now = new Date().toISOString();
  const durationDays = Math.max(1, Math.min(3650, Number(goal.duration_days) || 60));
  const startDate = goal.start_date || existingGoal?.start_date || getLocalDateString();
  const targetDate = goal.target_date || existingGoal?.target_date || null;

  if (!parseLocalDate(startDate) || (targetDate && !parseLocalDate(targetDate))) {
    throw new Error('Please provide valid goal dates.');
  }
  if (targetDate && targetDate < startDate) {
    throw new Error('Target date must be on or after the start date.');
  }

  return {
    ...existingGoal,
    ...goal,
    id: goal.id || existingGoal?.id || makeGoalId(),
    user_id: userId,
    name: goal.name.trim(),
    icon: goal.icon || existingGoal?.icon || 'Target',
    category: goal.category || existingGoal?.category || 'Personal',
    duration_days: durationDays,
    start_date: startDate,
    target_date: targetDate,
    habit_ids: [...new Set(Array.isArray(goal.habit_ids) ? goal.habit_ids.filter(Boolean) : [])],
    description: goal.description?.trim() || '',
    status: goal.status || existingGoal?.status || 'active',
    created_at: existingGoal?.created_at || goal.created_at || now,
    updated_at: now,
  };
};

const pendingKey = userId => 'quitmark_pending_goals_' + userId;
export function pendingGoals(userId) {
  try {
    const entries = JSON.parse(localStorage.getItem(pendingKey(userId)) || '[]');
    return entries.filter(entry => entry?.goal?.user_id === userId && entry.goal.id);
  } catch {
    return [];
  }
}

function replacePending(userId, id, entry) {
  const items = pendingGoals(userId);
  const rest = items.filter(item => item.goal.id !== id);
  if (!entry && items.length === rest.length) return;
  localStorage.setItem(pendingKey(userId), JSON.stringify(entry ? [entry, ...rest] : rest));
  invalidateGoalsCache(userId);
}

function mergePending(userId, rows) {
  const pending = pendingGoals(userId).map(item => item.goal);
  const ids = new Set(pending.map(row => row.id));
  return [...pending, ...rows.filter(row => !ids.has(row.id))];
}

const isNetworkError = error => error?.status === 0 ||
  /failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(error?.message);

async function persist(client, entry) {
  const {goal, base} = entry;
  const response = await runWithSessionRefresh(() => {
    const table = client.from('goals');
    const query = base
      ? table.update(goal).eq('user_id', goal.user_id).eq('id', goal.id).eq('updated_at', base)
      : table.insert(goal);
    return query.select().single();
  });
  if (response.error || !response.data?.id) {
    throw Object.assign(new Error(response.error?.message || 'Goal could not be saved.'), {status: response.status});
  }
  return response.data;
}

const loading = new Map();
export function invalidateGoalsCache(userId) {
  if (userId) loading.delete(userId);
  else loading.clear();
}

async function loadGoals(userId, request) {
  const client = await getSupabaseClient();
  if (!client) return readCachedGoals(userId);
  const response = await runWithSessionRefresh(() =>
    client.from('goals').select('*').eq('user_id', userId).order('created_at', {ascending:false})
  );
  if (response.error || !Array.isArray(response.data)) return readCachedGoals(userId);
  if (loading.get(userId) !== request) return readCachedGoals(userId);
  const rows = [...response.data];
  for (const entry of pendingGoals(userId)) {
    if (loading.get(userId) !== request) return readCachedGoals(userId);
    const index = rows.findIndex(row => row.id === entry.goal.id);
    const remote = rows[index];
    // Never recreate an edit deleted elsewhere or overwrite another device's edit.
    const alreadySaved = remote && Date.parse(remote.updated_at) === Date.parse(entry.goal.updated_at)
      && Object.keys(entry.goal).every(key => ['created_at','updated_at'].includes(key)
        || JSON.stringify(remote[key]) === JSON.stringify(entry.goal[key]));
    if (!alreadySaved) {
      if (entry.base ? remote?.updated_at !== entry.base : remote) continue;
      try {
        const saved = await persist(client, entry);
        if (index < 0) rows.unshift(saved);
        else rows[index] = saved;
      } catch {
        continue; // Keep the durable draft until the server acknowledges it.
      }
    }
    if (loading.get(userId) !== request) return readCachedGoals(userId);
    const remaining = pendingGoals(userId).filter(item => item.goal.updated_at !== entry.goal.updated_at || item.goal.id !== entry.goal.id);
    localStorage.setItem(pendingKey(userId), JSON.stringify(remaining));
  }
  if (loading.get(userId) !== request) return readCachedGoals(userId);
  writeCachedGoals(userId, rows);
  return mergePending(userId, rows);
}

export function discardDraft(userId, id) {
  replacePending(userId, id);
  return readCachedGoals(userId);
}

export function getGoals(userId) {
  if (!userId) return Promise.resolve([]);
  if (loading.has(userId)) return loading.get(userId).promise;
  const request = {};
  loading.set(userId, request);
  request.promise = loadGoals(userId, request).finally(() => {
    if (loading.get(userId) === request) loading.delete(userId);
  });
  return request.promise;
}

export async function saveGoal(goal, userId) {
  if (!userId) throw new Error('User is required to save a goal.');
  const existing = readCachedGoals(userId).find(row => row.id === goal?.id);
  const pending = pendingGoals(userId).find(item => item.goal.id === goal?.id);
  const entry = {
    goal: normalizeGoal(goal, userId, existing),
    base: pending ? pending.base : goal.updated_at || existing?.updated_at || null,
  };
  const client = await getSupabaseClient();
  if (!client) throw new Error('Goals service unavailable.');
  let saved;
  try {
    saved = await persist(client, entry);
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    replacePending(userId, entry.goal.id, entry);
    return entry.goal;
  }
  if (pending) replacePending(userId, saved.id);
  invalidateGoalsCache(userId);
  writeCachedGoals(userId, [saved, ...readRows(userId).filter(row => row.id !== saved.id)]);
  return saved;
}

export async function deleteGoal(goalId, userId) {
  if (!userId || !goalId) return false;
  const client = await getSupabaseClient();
  if (!client) return false;
  const pending = pendingGoals(userId).find(item => item.goal.id === goalId);
  if (pending && !pending.base) {
    // A local draft may have reached the server despite a lost response.
    const check = await runWithSessionRefresh(() =>
      client.from('goals').select('id').eq('user_id', userId).eq('id', goalId).order('id')
    );
    if (check.error || !Array.isArray(check.data)) return false;
    if (!check.data.length) {
      replacePending(userId, goalId);
      return true;
    }
  }
  const {data,error} = await runWithSessionRefresh(() =>
    client.from('goals').delete().eq('id', goalId).eq('user_id', userId).select('id')
  );
  if (error || data?.[0]?.id !== goalId) return false;
  invalidateGoalsCache(userId);
  replacePending(userId, goalId);
  writeCachedGoals(userId, readRows(userId).filter(row => row.id !== goalId));
  return true;
}

export function goalDates(days, start = new Date()) {
  const target = new Date(start);
  target.setDate(target.getDate() + days);
  return {start_date:getLocalDateString(start), target_date:getLocalDateString(target)};
}

export function calculateGoalStats(goal, habits = [], checkinsByHabit = {}, todayDateStr) {
  if (!goal) return null;

  const today = todayDateStr || getLocalDateString();
  const startDate = goal.start_date || today;
  const totalDays = Number(goal.duration_days) || 30;
  const endExclusive = Date.parse(startDate) + totalDays * 86400000;
  const start = parseLocalDate(startDate);
  const current = parseLocalDate(today);
  const diffDays = start && current ? Math.max(0, (Date.parse(today) - Date.parse(startDate)) / 86400000) : 0;
  const daysElapsed = Math.min(totalDays, diffDays);
  const linkedHabitIds = new Set(goal.habit_ids || []);
  const linkedHabits = habits.filter((habit) => linkedHabitIds.has(habit.id));
  const streaksByHabit = {};
  let totalHabitCompletions = 0;
  let totalMissedCount = 0;
  const completionDates = new Set();

  for (const habit of linkedHabits) {
    const habitCheckins = (checkinsByHabit[habit.id] || []).filter(record =>
      record.check_in_date >= startDate && record.check_in_date <= today
    );
    streaksByHabit[habit.id] = calculateCurrentStreak(habitCheckins, today);
    for (const record of habitCheckins) {
      if (record.check_in_date >= startDate && record.check_in_date <= today &&
          Date.parse(record.check_in_date) < endExclusive) {
        if (record.status === 'completed') {
          completionDates.add(record.check_in_date);
          totalHabitCompletions += 1;
        } else if (record.status === 'missed') totalMissedCount += 1;
      }
    }
  }

  const completedDaysCount = completionDates.size;
  const expired = goal.status !== 'completed' && diffDays >= totalDays;
  const requiredHabitDays = linkedHabits.length * totalDays;
  const completedHabitDays = Math.min(requiredHabitDays, totalHabitCompletions);
  const currentStreakDays = Object.values(streaksByHabit).reduce((total, streak) => total + streak, 0);
  const progressPercentage = goal.status === 'completed'
    ? 100
    : requiredHabitDays > 0
      ? Math.round(((expired ? completedHabitDays : currentStreakDays) / requiredHabitDays) * 100)
      : 0;
  return {
    totalDays,
    daysElapsed,
    daysRemaining: Math.max(0, totalDays - daysElapsed),
    completedDaysCount,
    totalHabitCompletions,
    completedHabitDays,
    requiredHabitDays,
    totalMissedCount,
    linkedHabits,
    streaksByHabit,
    isExpired: expired,
    progressPercentage,
    isCompleted: goal.status === 'completed' || progressPercentage >= 100,
  };
}

export function formatGoalDateRange(startDateIso, targetDateIso) {
  const formatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
  const start = parseLocalDate(startDateIso);
  const target = parseLocalDate(targetDateIso);
  return start && target
    ? `${start.toLocaleDateString('en-US', formatOptions)} – ${target.toLocaleDateString('en-US', formatOptions)}`
    : '';
}
