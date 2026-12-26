import { useCheckinSync } from './hooks/useCheckinSync';
import { useEffect, useRef, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setAuth, clearAuth } from './store/slices/authSlice';
import { resetHabitsState } from './store/slices/habitsSlice';
import { setActiveUserId } from './utils/auth/sessionGuard';
import { setNotificationUser } from './utils/notifications/inAppNotificationStore';
import { clearNotifiedStreakHabitIds } from './utils/notifications/streakNotifier';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

import ProtectedRoute from './routes/ProtectedRoute';
import PublicAuthRoute from './routes/PublicAuthRoute';
import LoadingScreen from './components/common/LoadingScreen';
import DashboardSkeleton from './components/skeletons/DashboardSkeleton';
import ClockSkewBanner from './components/common/ClockSkewBanner';

import RootLayout from './layouts/RootLayout';
import { isMobileApp } from './utils/platform';

// Lazy load all pages on demand for optimal initial load speed
const LandingPage = lazy(() => import('./pages/LandingPage'));
const MobileStarterPage = lazy(() => import('./pages/MobileStarterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));

// Lazy load secondary routes on demand
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const HabitHistoryPage = lazy(() => import('./pages/HabitHistoryPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const FaqPage = lazy(() => import('./pages/FaqPage'));
const ReportBugPage = lazy(() => import('./pages/ReportBugPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const HabitsPage = lazy(() => import('./pages/HabitsPage'));
const ConfirmEmailPage = lazy(() => import('./pages/ConfirmEmailPage'));

export default function App() {
  const pendingCount = useCheckinSync();
  const dispatch = useDispatch();
  const activeUserIdRef = useRef(null);

  useEffect(() => {
    const clearUserState = (clearCaches = false) => {
      activeUserIdRef.current = null;
      setActiveUserId(null);
      setNotificationUser(null);
      clearNotifiedStreakHabitIds();
      dispatch(clearAuth());
      dispatch(resetHabitsState());
      if (clearCaches) {
        void Promise.all([
          import('./services/habitService'),
          import('./services/reminderService'),
          import('./services/goalService'),
          import('./services/leaderboardService'),
          import('./services/authService'),
        ]).then(([habits, reminders, goals, leaderboard, auth]) => {
          habits.clearCachedUser();
          reminders.clearCachedReminderUser();
          goals.invalidateGoalsCache();
          leaderboard.invalidateLeaderboardCache();
          auth.clearCachedTimezone();
        });
      }
    };

    const isConfirmationUrl = () => {
      if (typeof window === 'undefined') return false;
      const path = window.location.pathname;
      const isConfirmPath =
        path === '/confirm-email' ||
        path.startsWith('/confirm-email/') ||
        path === '/confirm' ||
        path === '/verify-email';
      const hash = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(hash);
      const searchParams = new URLSearchParams(window.location.search);
      const type = hashParams.get('type') || searchParams.get('type');
      const isSignupType =
        type === 'signup' ||
        type === 'email_confirmation' ||
        type === 'invite';
      return isConfirmPath || isSignupType;
    };

    // If an email confirmation link arrives (including any legacy /dashboard redirect links),
    // immediately intercept, redirect to /confirm-email, and never allow automatic login.
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(hash);
      const searchParams = new URLSearchParams(window.location.search);
      const type = hashParams.get('type') || searchParams.get('type');
      const isSignupType =
        type === 'signup' ||
        type === 'email_confirmation' ||
        type === 'invite';

      if (isSignupType && !window.location.pathname.startsWith('/confirm-email')) {
        clearUserState();
        window.location.replace(`/confirm-email${window.location.search}${window.location.hash}`);
        return;
      }
    }

    // Let the SDK restore and refresh its own session. A second startup read
    // could finish after SIGNED_IN and overwrite a successful login.
    let disposed = false;
    let receivedChange = false;
    let timezoneTimer;
    let subscription;
    let supabase;
    const hasStoredSession = typeof window !== 'undefined' && Object.keys(window.localStorage).some(key => key.startsWith('sb-') && key.endsWith('-auth-token'));
    const authStartupTimer = setTimeout(() => {
    void import('./services/authService').then(async ({ onAuthStateChange }) => {
      if (disposed) return;
      supabase = (await import('./lib/supabase')).default;
      const result = onAuthStateChange((event, session) => {
      if (disposed || (event === 'INITIAL_SESSION' && receivedChange)) return;
      if (event !== 'INITIAL_SESSION') receivedChange = true;
      if (event === 'SIGNED_OUT' || isConfirmationUrl() ||
          (event === 'INITIAL_SESSION' && !session)) {
        clearTimeout(timezoneTimer);
        clearUserState(event === 'SIGNED_OUT');
        if (event === 'SIGNED_OUT') {
          void import('./utils/notifications/pushSubscription').then(({ unsubscribeFromPush }) => unsubscribeFromPush()).catch(() => {});
        }
        return;
      }

      const user = session?.user;
      if (!user) return;
      if (activeUserIdRef.current !== user.id) {
        if (activeUserIdRef.current) clearUserState();
        activeUserIdRef.current = user.id;
        setActiveUserId(user.id);
        setNotificationUser(user.id);
      }
      dispatch(setAuth({ user, session }));
      // Run outside the auth callback so the SDK can release its lock.
      clearTimeout(timezoneTimer);
      timezoneTimer = setTimeout(() => {
        void import('./services/authService').then(({ syncUserTimezone }) => syncUserTimezone());
      }, 0);
    });
      subscription = result.data.subscription;
    }).catch(() => {
      if (!disposed) clearUserState();
    });
    }, hasStoredSession ? 0 : 2500);

    // 4. Handle Capacitor native deep link redirect (e.g. from Google OAuth callback)
    let appUrlListener = null;
    if (Capacitor.isNativePlatform()) {
      appUrlListener = CapApp.addListener('appUrlOpen', async (event) => {
        try {
          await Browser.close().catch(() => {});
        } catch {
          // ignore
        }

        const url = event.url;
        if (!url) return;

        // PKCE Code flow: ?code=...
        if (url.includes('code=')) {
          try {
            const urlObj = new URL(url);
            const code = urlObj.searchParams.get('code');
            if (code && supabase) {
              await supabase.auth.exchangeCodeForSession(code);
            }
          } catch (err) {
            console.error('[Quitmark] Error exchanging code for session:', err);
          }
          return;
        }

        // Implicit access_token flow: #access_token=...&refresh_token=...
        if (url.includes('#') && url.includes('access_token=')) {
          try {
            const hash = url.split('#')[1];
            const params = new URLSearchParams(hash);
            const access_token = params.get('access_token');
            const refresh_token = params.get('refresh_token');
            if (access_token && refresh_token && supabase) {
              await supabase.auth.setSession({ access_token, refresh_token });
            }
          } catch (err) {
            console.error('[Quitmark] Error setting session from hash:', err);
          }
        }
      });
    }

    // 5. Handle Android hardware/gesture back button
    let backButtonListener = null;
    if (Capacitor.isNativePlatform()) {
      backButtonListener = CapApp.addListener('backButton', ({ canGoBack }) => {
        const currentPath = window.location.pathname;
        if (currentPath === '/') {
          if (typeof window.__quitmark_step_back === 'function') {
            const handled = window.__quitmark_step_back();
            if (handled) return;
          }
          CapApp.exitApp();
          return;
        }
        if (currentPath === '/dashboard' || currentPath === '/login' || !canGoBack) {
          CapApp.exitApp();
        } else {
          window.history.back();
        }
      });
    }

    return () => {
      disposed = true;
      clearTimeout(authStartupTimer);
      clearTimeout(timezoneTimer);
      subscription?.unsubscribe();
      if (appUrlListener) {
        appUrlListener.then((handle) => handle.remove()).catch(() => {});
      }
      if (backButtonListener) {
        backButtonListener.then((handle) => handle.remove()).catch(() => {});
      }
    };
  }, [dispatch]);

  return (
    <BrowserRouter>
      <ClockSkewBanner />
      {pendingCount > 0 && (
        <div role="status" className="bg-amber-100 px-3 py-2 text-center text-sm text-amber-950">
          Unsynced check-ins ({pendingCount}). Reconnect before midnight to save them.
        </div>
      )}
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          {/* 1. Standalone Email Confirmation Routes (No Sidebar, No Navbar, No Footer) */}
          <Route path="/confirm-email" element={<ConfirmEmailPage />} />
          <Route path="/confirm" element={<ConfirmEmailPage />} />
          <Route path="/verify-email" element={<ConfirmEmailPage />} />

          {/* 2. Standalone Authentication Routes (No Sidebar, No Navbar, No Footer) */}
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route element={<PublicAuthRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
          </Route>

          {/* 3. Public Website & Marketing / App Shell Routes */}
          <Route path="/" element={<RootLayout />}>
            <Route index element={isMobileApp() ? <MobileStarterPage /> : <LandingPage />} />
            <Route path="faq" element={<FaqPage />} />
            <Route path="report-bug" element={<ReportBugPage />} />

            {/* Protected Routes (redirect to /login if unauthenticated) */}
            <Route element={<ProtectedRoute />}>
              <Route
                path="dashboard"
                element={(
                  <Suspense fallback={<DashboardSkeleton />}>
                    <DashboardPage />
                  </Suspense>
                )}
              />
              <Route path="habits" element={<HabitsPage />} />
              <Route path="leaderboard" element={<LeaderboardPage />} />
              <Route path="goals" element={<GoalsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="habits/:habitId" element={<HabitHistoryPage />} />
            </Route>
          </Route>

          {/* 4. Global 404 Fallback (Outside RootLayout to prevent leaking authenticated sidebar) */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
