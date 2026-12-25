# Quitmark

Quitmark is a habit tracker for building routines and breaking unwanted habits. Create a habit, check in each day, and review your streaks and progress. Set goals and reminders to stay consistent.

## Tech stack

React, Redux Toolkit, Tailwind CSS, Vite, Supabase (Auth and PostgreSQL), Workbox (PWA), and Capacitor (Android).

## Run locally

Install Git and Node.js 22.14+ and create a Supabase project.

```sh
git clone https://github.com/Khustar04/Quitmark---AI-based-Habit-tracker.git
cd Quitmark---AI-based-Habit-tracker
npm ci
```

1. Copy `.env.example` to `.env`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from your project. The VAPID public key is for web push.
2. Run the SQL files in `supabase/migrations/` in filename order in your new project's SQL Editor.
3. Run `npm run dev`, open the local URL shown in the terminal, and create an account.
