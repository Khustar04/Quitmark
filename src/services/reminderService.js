import supabase from '../lib/supabase';
import { requestWithSession } from './authService';

let cachedUser = null;
let cachedUserExpiry = 0;

let cachedReminders = null;
let cachedRemindersTime = 0;
let inFlightRemindersPromise = null;
const REMINDER_CACHE_TTL_MS = 20000;

export const invalidateRemindersCache = () => {
  cachedReminders = null;
  cachedRemindersTime = 0;
  inFlightRemindersPromise = null;
};

export const clearCachedReminderUser = () => {
  cachedUser = null;
  cachedUserExpiry = 0;
  invalidateRemindersCache();
};

/**
 * Verifies that the Supabase client is initialized and returns the authenticated user.
 * (Caches in-memory for 5 seconds to eliminate duplicate auth storage reads across concurrent queries)
 */
const getAuthenticatedUser = async () => {
  if (!supabase) {
    throw new Error(
      'Supabase environment variables are missing. Please configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.'
    );
  }

  const now = Date.now();
  if (cachedUser && now < cachedUserExpiry) {
    return cachedUser;
  }

  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.user) {
    throw new Error('You must be logged in to perform this action.');
  }

  cachedUser = session.user;
  cachedUserExpiry = now + 5000;
  return cachedUser;
};

const runQuery = async query => {
  const { data, error, status } = await requestWithSession(query);
  if (error && status === 0) throw Object.assign(new Error(error.message), { offline: true });
  if (error) throw error;
  return data;
};

/**
 * Fetches the reminder for a specific habit (if any).
 */
export const getReminder = async (habitId) => {
  await getAuthenticatedUser();

  return await runQuery(() =>
    supabase
      .from('habit_reminders')
      .select('id, habit_id, user_id, enabled, reminder_time, repeat_type, repeat_days, updated_at')
      .eq('habit_id', habitId)
      .maybeSingle()
  );
};

/**
 * Fetches all reminders for the current user.
 * Features in-memory caching and request deduplication.
 */
export const getAllReminders = async ({ force = false } = {}) => {
  const user = await getAuthenticatedUser();
  const now = Date.now();

  if (!force && cachedReminders && now - cachedRemindersTime < REMINDER_CACHE_TTL_MS) {
    return cachedReminders;
  }

  if (inFlightRemindersPromise) {
    return inFlightRemindersPromise;
  }

  const pending = (async () => {
    try {
      const data = await runQuery(() =>
        supabase
          .from('habit_reminders')
          .select('id, habit_id, user_id, enabled, reminder_time, repeat_type, repeat_days, updated_at')
          .eq('user_id', user.id)
      );

      cachedReminders = data || [];
      cachedRemindersTime = Date.now();
      return cachedReminders;
    } finally {
      if (inFlightRemindersPromise === pending) inFlightRemindersPromise = null;
    }
  })();
  inFlightRemindersPromise = pending;

  return inFlightRemindersPromise;
};

/**
 * Creates or updates a reminder for a habit.
 * Uses upsert on the unique habit_id constraint.
 */
export const upsertReminder = async (habitId, { enabled, reminderTime, repeatType, repeatDays }) => {
  const user = await getAuthenticatedUser();

  const result = await runQuery(() =>
    supabase
      .from('habit_reminders')
      .upsert(
        {
          user_id: user.id,
          habit_id: habitId,
          enabled: enabled !== false,
          reminder_time: reminderTime,
          repeat_type: repeatType || 'DAILY',
          repeat_days: repeatType === 'SELECTED_DAYS' ? (repeatDays || []) : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'habit_id' }
      )
      .select()
      .single()
  );

  invalidateRemindersCache();
  return result;
};

/**
 * Deletes the reminder for a habit.
 */
export const deleteReminder = async (habitId) => {
  const user = await getAuthenticatedUser();

  await runQuery(() =>
    supabase
      .from('habit_reminders')
      .delete()
      .eq('habit_id', habitId)
      .eq('user_id', user.id)
  );

  invalidateRemindersCache();
  return true;
};

// ─── Push Subscription CRUD ──────────────────────────────────────────────────

/**
 * Saves (upserts) a Web Push subscription to the database.
 */
export const savePushSubscription = async (subscription) => {
  const user = await getAuthenticatedUser();

  if (!subscription || typeof subscription.toJSON !== 'function') {
    throw new Error('Invalid push subscription.');
  }

  const subJson = subscription.toJSON();

  if (!subJson?.endpoint || !subJson?.keys?.p256dh || !subJson?.keys?.auth) {
    throw new Error('Invalid push subscription: endpoint or encryption keys are missing.');
  }

  return await runQuery(() =>
    supabase
      .from('push_subscriptions')
      .upsert(
        {
          user_id: user.id,
          endpoint: subJson.endpoint,
          p256dh: subJson.keys.p256dh,
          auth: subJson.keys.auth,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      )
      .select()
      .single()
  );
};

/**
 * Deletes a push subscription by its endpoint.
 */
export const deletePushSubscription = async (endpoint) => {
  const user = await getAuthenticatedUser();

  await runQuery(() =>
    supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('user_id', user.id)
  );

  return true;
};
