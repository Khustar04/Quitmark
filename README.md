# Quitmark

**[Live Demo](https://quitmark.vercel.app/)**

![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Redux Toolkit](https://img.shields.io/badge/Redux_Toolkit-764ABC?style=flat-square&logo=redux&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-164E3D?style=flat-square&logo=supabase&logoColor=3ECF8E)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-1169A5?style=flat-square&logo=capacitor&logoColor=white)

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

Expand a gallery and select any screenshot to view it at full size. All examples use sample data.

<details>
<summary><strong>Desktop screenshots</strong> (11)</summary>

[![Quitmark landing page](./screenshots/landing-page.png)](./screenshots/landing-page.png)

#### Daily tracking

| Dashboard | Habit management |
| --- | --- |
| [![Dashboard with three of six daily habits completed](./screenshots/dashboard.png)](./screenshots/dashboard.png) | [![Habit cards with streaks and daily check-in controls](./screenshots/habit-management.png)](./screenshots/habit-management.png) |
| **Habit progress** | **Notifications** |
| [![Morning walk history and contribution heatmap](./screenshots/progress.png)](./screenshots/progress.png) | [![Reminder and streak notifications](./screenshots/notifications.png)](./screenshots/notifications.png) |
| **Goals** | **Leaderboard** |
| [![Goals with progress and linked habits](./screenshots/goals.png)](./screenshots/goals.png) | [![Leaderboard ranked by current streak](./screenshots/leaderboard.png)](./screenshots/leaderboard.png) |

#### Account and settings

| Login | Registration |
| --- | --- |
| [![Sign in with email or Google](./screenshots/login.png)](./screenshots/login.png) | [![Create a Quitmark account](./screenshots/register.png)](./screenshots/register.png) |
| **Settings** | **Password reset** |
| [![Account, theme and notification preferences](./screenshots/settings.png)](./screenshots/settings.png) | [![Choose a new password](./screenshots/password-reset.png)](./screenshots/password-reset.png) |

</details>

<details>
<summary><strong>Mobile screenshots</strong> (11)</summary>

| Welcome | Login | Registration |
| :---: | :---: | :---: |
| [![Quitmark mobile welcome screen](./screenshots/mobile/landing-page.png)](./screenshots/mobile/landing-page.png) | [![Email and Google login on mobile](./screenshots/mobile/login.png)](./screenshots/mobile/login.png) | [![Create an account on mobile](./screenshots/mobile/register.png)](./screenshots/mobile/register.png) |

| Dashboard | Habits | Progress | Goals |
| :---: | :---: | :---: | :---: |
| [![Daily check-ins and streaks on mobile](./screenshots/mobile/dashboard.png)](./screenshots/mobile/dashboard.png) | [![Habit management and reminders on mobile](./screenshots/mobile/habit-management.png)](./screenshots/mobile/habit-management.png) | [![Morning walk history and streaks on mobile](./screenshots/mobile/progress.png)](./screenshots/mobile/progress.png) | [![Goals and completion progress on mobile](./screenshots/mobile/goals.png)](./screenshots/mobile/goals.png) |
| **Leaderboard** | **Notifications** | **Settings** | **Password reset** |
| [![Rankings by current streak on mobile](./screenshots/mobile/leaderboard.png)](./screenshots/mobile/leaderboard.png) | [![Reminders and streak alerts on mobile](./screenshots/mobile/notifications.png)](./screenshots/mobile/notifications.png) | [![Account and notification settings on mobile](./screenshots/mobile/settings.png)](./screenshots/mobile/settings.png) | [![Set a new password on mobile](./screenshots/mobile/password-reset.png)](./screenshots/mobile/password-reset.png) |

</details>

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
