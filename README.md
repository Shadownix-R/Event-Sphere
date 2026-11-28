# Event Sphere

Event Sphere is a live event and tournament scoring app. The public page shows event schedules, live scores, results, notices, and coordinator names. Staff sign in to manage events and update scores. Changes are stored in Supabase and delivered to public viewers in real time.

## Features

- Public event board with status filters and live score updates
- Published notices and event results
- Staff access for Super Admins, Admins, and event Coordinators
- Event scheduling, coordinator assignments, score entry, and result management
- Role-based access controls backed by Supabase Row Level Security
- Responsive React interface

## Tech stack

- React 19 and Vite
- React Router
- Supabase Auth, PostgreSQL, Edge Functions, and Realtime
- Tailwind CSS through the Vite plugin

## Run locally

Requirements: Node.js and npm.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Add a `.env.local` file in the project root with your Supabase project URL and publishable key:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

   These values are used by the browser app. Never put a Supabase service-role key in `.env.local` or frontend code.

3. Start the development server:

   ```bash
   npm run dev
   ```

If Supabase is not configured, the app still starts, but live data and staff sign-in are unavailable.

## Available commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create a production build in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm run seed:admins` | Create or update the initial staff accounts |

## Supabase setup

The SQL migrations in `supabase/migrations/` create the database schema, access policies, live update publication, score update RPC, and dashboard workflows. For an existing Supabase project, link it, inspect its migration history, and apply the project migrations:

```bash
npx supabase link --project-ref your-project-ref
npx supabase migration list --remote
npx supabase db push --remote
```

Do not run `db reset` against a live project. Configure Supabase Auth redirect URLs for your local and deployed app URLs.

Deploy the Edge Functions:

```bash
npx supabase functions deploy resolve-login --no-verify-jwt
npx supabase functions deploy manage-coordinator
npx supabase functions deploy manage-admin
```

The login resolver runs before a user has authenticated, so it is deployed without gateway JWT verification. The coordinator and admin management functions require authenticated requests. Supabase supplies the functions with project secrets; keep the service-role key server-side.

## Seed initial staff accounts

Run the seed script only in a trusted shell. It requires one Super Admin email/password, exactly seven unique Admin emails, and either seven individual Admin passwords or one shared seed password.

```bash
export SUPABASE_URL="https://your-project.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
export SUPER_ADMIN_EMAIL="super-admin@example.com"
export SUPER_ADMIN_PASSWORD="use-a-strong-password"
export ADMIN_EMAILS="admin1@example.com,admin2@example.com,admin3@example.com,admin4@example.com,admin5@example.com,admin6@example.com,admin7@example.com"
export ADMIN_PASSWORDS="password1,password2,password3,password4,password5,password6,password7"
npm run seed:admins
```

Alternatively, set `ADMIN_SEED_PASSWORD` to use one password for all seven Admin accounts instead of `ADMIN_PASSWORDS`. Keep these secrets out of source control and rotate any temporary credentials after setup.

## Roles and workflows

- **Super Admin:** manages staff Admin accounts and all event operations.
- **Admin:** manages events, coordinator accounts and assignments, scores, results, and notices.
- **Coordinator:** updates scores for assigned events.
- **Public viewer:** sees published event information without signing in.

Coordinator score updates use a version-checked database function. Coordinator login IDs and contact details are restricted to authorized staff; public coordinator data includes names and photos only.

## Deployment

The app can be deployed to Vercel using the standard Vite build settings. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the Vercel environment settings. The `vercel.json` rewrite supports client-side routes.
