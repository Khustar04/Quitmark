# Quitmark

Quitmark is a habit tracker for anyone trying to build a daily routine or break an unwanted habit. When you're working on several habits at once, it's easy to forget what you planned for today or lose track of how often you followed through.

Quitmark brings your daily habits together on one dashboard. Set reminders, mark each habit as completed or missed, and use your streaks and calendar history to spot patterns over time.

For example, you might set a 30-day goal to **read before bed**. If your calendar shows you often miss Fridays, you can try reading earlier that day and see whether the change helps.

## Features

| Feature | What you can do |
| --- | --- |
| Account access | Register with email, confirm your account, or sign in with Google. Request a password reset if you lose access. |
| Dashboard | See today's habits, check which ones are still pending, and review your progress at a glance. |
| Habit management | Create, categorize, rename, or delete habits as your routine changes. |
| Daily check-ins | Mark a habit completed or missed. You can change your answer or reset it to pending until the end of the local day. |
| Streaks and history | Compare your current streak with your personal best. A calendar heatmap shows completed and missed days so you can spot patterns. |
| Goals | Link several habits to a goal, choose a duration, and track completed days and time remaining. Completing multiple linked habits on the same day counts as one day of progress. |
| Reminders | Allow notifications, choose morning, afternoon, or evening reminders, and enable alerts when a streak is at risk. |
| Leaderboard | Compare your current streak with other users' streaks. |
| Settings and appearance | Manage account and notification preferences, switch between light and dark themes, and use the responsive layout on desktop or mobile. |

### What happens offline?

You can view cached goals and save goal edits on your device. When you reconnect, Quitmark retries pending changes. If another device changed the same goal, your draft stays local so you can review it.

Offline check-ins are queued on the device. **Reconnect before local midnight** so they can sync. Yesterday's check-ins cannot be submitted as today's activity.

## Screenshots

To add a screenshot, save the PNG in [`screenshots/`](./screenshots/) using the filename below. In this README, remove the `<!--` and `-->` around its image line, then commit both files. Use sample data and hide personal details.

### Getting started

**Landing Page** ? `landing-page.png` ? The introduction and entry points for new and returning users.

<!-- ![Landing Page](./screenshots/landing-page.png) -->

**Login** ? `login.png` ? Email and Google sign-in options.

<!-- ![Login](./screenshots/login.png) -->

**Registration** ? `register.png` ? The new account form.

<!-- ![Registration](./screenshots/register.png) -->

### Daily tracking

**Dashboard** ? `dashboard.png` ? Today's habits and check-in status.

<!-- ![Dashboard](./screenshots/dashboard.png) -->

**Habit Management** ? `habit-management.png` ? The habit list and controls for adding or editing a habit.

<!-- ![Habit Management](./screenshots/habit-management.png) -->

**Habit Progress** ? `progress.png` ? A habit's history, heatmap, and streaks.

<!-- ![Progress](./screenshots/progress.png) -->

### Notifications and account settings

**Notifications** ? `notifications.png` ? Reminders and streak alerts.

<!-- ![Notifications](./screenshots/notifications.png) -->

**Settings** ? `settings.png` ? Account, appearance, and notification preferences.

<!-- ![Settings](./screenshots/settings.png) -->

**Password Reset** ? `password-reset.png` ? The password recovery screen.

<!-- ![Password Reset](./screenshots/password-reset.png) -->

## Tech stack

- **Frontend** ? React, Redux Toolkit, React Router, Tailwind CSS, and Vite
- **Backend** ? Supabase Auth, PostgreSQL, and Supabase Edge Functions
- **Web and Android** ? Workbox for PWA caching, Web Push for browser notifications, and Capacitor for Android

## Run locally

You'll need Git, Node.js 22.14 or later, npm, and a new Supabase project.

```sh
git clone https://github.com/Khustar04/Quitmark.git
cd Quitmark
npm ci
```

1. Copy [`.env.example`](./.env.example) to `.env`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from your Supabase project. Keep `.env` out of Git.
2. Run the SQL files in [`supabase/migrations/`](./supabase/migrations/) in filename order in the project's SQL Editor.
3. Run `npm run dev` and open the local URL shown in the terminal.
4. Create an account, add your first habit, and check in from the dashboard.

Google sign-in and web push need separate configuration. For web push, the frontend uses `SUPABASE_VAPID_PUBLIC_KEY` and the backend uses the [reminder function](./supabase/functions/send-habit-reminders/).

Run `npm test` for automated tests or `npm run build` for a production build.
