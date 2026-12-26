import { useEffect, useSyncExternalStore } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { flushCheckins, queuedCheckins } from '../services/checkinQueue';
import { setError, setHabitCheckinOptimistic, removeHabitCheckinOptimistic } from '../store/slices/habitsSlice';
import { useLocalDate } from './useLocalDate';

function subscribe(notify) {
  window.addEventListener('checkin-queue', notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener('checkin-queue', notify);
    window.removeEventListener('storage', notify);
  };
}

export function useCheckinSync() {
  const userId = useSelector(state => state.auth.user?.id);
  const dispatch = useDispatch();
  const day = useLocalDate();

  useEffect(() => {
    if (!userId) return;
    const sync = () => {
      if (!queuedCheckins(userId).length) return;
      void import('../services/habitService').then(({ submitCheckin }) => flushCheckins(userId, submitCheckin, ({habitId, day, status}, saved, expired) => {
        if (saved && saved !== true) {
          dispatch(setHabitCheckinOptimistic({habitId, checkin:saved}));
        } else {
          dispatch(removeHabitCheckinOptimistic({habitId, checkInDate:day}));
        }
        if (expired) dispatch(setError('An offline check-in expired before it could sync.'));
        else if (status === 'completed') void import('../utils/notifications/nativeReminderService').then(({ isNativeApp, cancelTodayNativeHabitReminder }) => isNativeApp() && cancelTodayNativeHabitReminder(habitId));
      })).catch(() => dispatch(setError('Unable to sync offline check-ins.')));
    };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('focus', sync);
    };
  }, [userId, dispatch, day]);
  return useSyncExternalStore(subscribe, () => userId ? queuedCheckins(userId).length : 0);
}
