# OpportunityRadar 📡

WhatsApp-first + Mobile PWA web app that turns any forwarded Malaysian campus
poster (hackathons, paid event crew gigs, scholarships, merit workshops) into:

1. **1-Tap Clickable QR Link** — decoded directly from the poster image.
2. **Instant Class-Timetable Clash Check** — e.g. `✅ Free Sat 2–6pm` or
   `⚠️ Clashes with Thu 2–4pm Lab` (Asia/Kuala_Lumpur, UTC+8).
3. **Deadline + 1-Tap Google Calendar / `.ics` Reminder** — plus optional free
   T-24h / T-6h email nudges.
4. **Clean Mobile Triage Dashboard** — Save vs Pass, deadline edits, and
   1-tap copyable student info chips for fast Google Form filling.

Full technical spec: [`OPPORTUNITY_RADAR_SPEC.md`](./OPPORTUNITY_RADAR_SPEC.md)

## Tech Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres +
Storage) · Google Gemini 2.5 Flash · sharp + jsQR · Meta WhatsApp Cloud API ·
Resend + GitHub Actions cron · Vitest · Vercel

## Local Development

```bash
pnpm install
cp .env.example .env.local   # fill in your Supabase keys
pnpm dev
```

Then open http://localhost:3000 (health check: http://localhost:3000/api/health).

## Scripts

| Command           | Purpose                                  |
| :---------------- | :--------------------------------------- |
| `pnpm dev`        | Start the dev server                     |
| `pnpm build`      | Production build                         |
| `pnpm lint`       | ESLint                                   |
| `pnpm typecheck`  | `tsc --noEmit`                           |
| `pnpm test`       | Vitest unit tests                        |

## Supabase Setup

1. Create a free Supabase project.
2. Run `supabase/schema.sql` in the SQL Editor.
3. Create a public storage bucket named `posters` (5MB image limit).
4. Copy the project URL, Anon Key, and Service Role Key into `.env.local`.
