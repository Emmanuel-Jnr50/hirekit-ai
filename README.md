# HireKit

AI job-application kit: tailored CV, cover letter, match score and interview prep from one CV + one job posting.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (Auth + Postgres) · Claude API · Jina Reader · Paystack / Lemon Squeezy · PostHog. Exports to PDF + DOCX.

> **Build status:** Stage 3 — Generation, in beta testing. The paywall and payments are intentionally deferred until testers validate the core flow. See the roadmap below.

## Roadmap

- [x] **Stage 1 — Auth + foundation:** project scaffold, DB schema, email + Google auth, protected dashboard, PostHog signup event, rate-limit helper.
- [x] **Stage 2 — CV parsing:** PDF/DOCX upload to Supabase Storage (`cvs`), server-side text extraction, AI parse to structured JSON (Anthropic or Gemini), `cv_uploaded` event.
- [x] **Stage 3 — Generation:** Jina Reader job fetch with paste fallback, AI generation in 4 tabs, match score, 5 interview Q&As, per-user rate limiting.
- [ ] **Stage 4 — Paywall:** 1 free blurred kit + watermarked export, plan gates, upgrade screen.
- [ ] **Stage 5 — Payments:** Paystack (NG) + Lemon Squeezy (international), signed webhooks, plan/credit updates.
- [ ] **Stage 6 — Export:** editable results, PDF + DOCX download.
- [ ] **Stage 7 — Landing page + PWA:** hero, demo, pricing, FAQ, manifest and icons.

## Folder structure

```
hirekit/
├── src/
│   ├── app/
│   │   ├── (auth)/                 # public auth screens
│   │   ├── (app)/dashboard/        # protected dashboard + CV upload
│   │   ├── api/
│   │   │   ├── auth/record-signup/route.ts
│   │   │   ├── cv/upload/route.ts  # Stage 2: upload, extract, parse, store
│   │   │   └── feedback/route.ts   # beta feedback capture
│   │   ├── auth/callback|confirm/  # OAuth + email confirmation
│   │   ├── globals.css, layout.tsx, page.tsx, icon.svg
│   ├── components/
│   │   ├── analytics/              # PostHog provider
│   │   ├── auth/                   # auth form
│   │   ├── cv/upload-cv-card.tsx   # Stage 2 UI
│   │   ├── feedback/               # in-app beta feedback button
│   │   └── ui/                     # button, input, field, alert, spinner
│   ├── lib/
│   │   ├── analytics/              # client/server PostHog helpers, event names
│   │   ├── auth/                   # idempotent signup recording
│   │   ├── cv/                     # Stage 2: extract-text.ts, parse.ts
│   │   ├── supabase/               # browser, server, admin, middleware clients
│   │   ├── env.ts, utils.ts
│   └── types/database.ts           # hand-written schema types
├── supabase/schema.sql
├── docs/deployment.md
├── middleware.ts
├── .env.example
└── package.json
```

## Environment variables

Copy `.env.example` to `.env.local` and fill it in. Server-only keys never reach the browser (no `NEXT_PUBLIC_` prefix).

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Auth redirect URIs and absolute links |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser/server-auth client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only storage/webhook/admin operations |
| `AI_PROVIDER` | `anthropic` (default) or `gemini` |
| `ANTHROPIC_API_KEY` | Required when `AI_PROVIDER=anthropic` |
| `ANTHROPIC_MODEL` | Optional Anthropic model override |
| `GEMINI_API_KEY` | Required when `AI_PROVIDER=gemini` |
| `GEMINI_MODEL` | Optional Gemini model override (must be a valid model ID; default `gemini-2.0-flash`) |
| `GEMINI_FALLBACK_MODEL` | Optional second Gemini model to try if the primary is overloaded |
| `JINA_READER_URL` | Job-post reader base URL (defaults to `https://r.jina.ai/`) |
| `JINA_API_KEY` | Optional Jina key for higher reader limits |
| `FIRECRAWL_API_KEY`, `FIRECRAWL_API_URL` | Optional scraping fallback (recommended for Indeed) |
| `SCRAPER_API_KEY`, `SCRAPER_API_URL` | Optional ScraperAPI fallback for blocked job boards |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Client analytics |
| `POSTHOG_API_KEY`, `POSTHOG_HOST` | Server analytics |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_MONTHLY_PLAN_CODE`, `PAYSTACK_FIVE_PACK_CODE` | NG payments (Stage 5) |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Paystack checkout script |
| `LEMON_SQUEEZY_API_KEY`, `LEMON_SQUEEZY_STORE_ID`, `LEMON_SQUEEZY_WEBHOOK_SECRET` | International payments (Stage 5) |
| `NEXT_PUBLIC_LS_MONTHLY_VARIANT_ID`, `NEXT_PUBLIC_LS_FIVE_PACK_VARIANT_ID` | Checkout buttons |

## Local setup (Stage 1)

1. `npm install`
2. Create a Supabase project. Run `supabase/schema.sql` in the SQL editor.
3. Copy `.env.example` → `.env.local`; add Supabase URL, anon key and service role key. Other keys can be left blank until their stage.
4. In Supabase → Authentication → URL Configuration, set Site URL to `http://localhost:3000` and add `http://localhost:3000/**` to redirect URLs.
5. Enable Google provider (client ID/secret) if you want OAuth; add `http://localhost:3000/auth/callback` as an authorized redirect URI.
6. In Authentication → Email Templates → Confirm signup, change the confirmation URL to:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`
   (use `type=magiclink` for magic links and `type=recovery` for password resets). Without this, Supabase's default link bypasses our confirm route.
7. `npm run dev` and open `http://localhost:3000`.

> **ChunkLoadError / missing chunks:** stop the dev server, run `npm run dev:clean`, then hard-refresh the browser. Never run `npm run build` while `next dev` is running — both write to `.next` and will corrupt the dev chunks.

## Beta testing launch

The app is paywall-free during beta, so testers get full access. Before sending a link:

1. Re-run `supabase/schema.sql` so the `feedback` table exists. Re-running is safe.
2. In Supabase → Authentication → Providers → Email, **turn off “Confirm email”** for the fastest tester onboarding, or configure custom SMTP if you want confirmation emails. If you keep confirmation on, apply the confirm-signup template in step 6 of Local setup.
3. Deploy to Vercel ([docs/deployment.md](docs/deployment.md)) and set `NEXT_PUBLIC_APP_URL` to the deployed origin.
4. Add the deployed origin to Supabase → Authentication → URL Configuration (Site URL + redirect URLs) and to Google OAuth authorized redirects if using Google sign-in.
5. Confirm PostHog keys are set so `signup`, `cv_uploaded`, `kit_generated` and `feedback_submitted` land in your project.
6. Read tester notes in Supabase → Table Editor → `feedback` (or from the PostHog event). The in-app **Feedback** button appears on the dashboard and every kit page.
7. Share [docs/beta-testing.md](docs/beta-testing.md) with testers — it has the test flow, what to report, known limitations, and a copy-paste invite message.

Notes:

- No paywall, credits are not decremented, and the dashboard shows “Unlimited” during beta.
- Generation is rate-limited to 10 kits/hour/user; CV uploads to 10/hour; job-link checks to 30/hour. These are anti-abuse limits, not billing.
- Indeed/Glassdoor/Workday links may need the paste fallback unless Firecrawl/ScraperAPI keys are configured.

## Testing Stage 3

Prereqs: Stage 1/2 working and an AI key configured (`AI_PROVIDER` + Anthropic/Gemini key). Job-link readers are optional: direct HTML, JSON-LD and ATS APIs work without keys; add `JINA_API_KEY`, `FIRECRAWL_API_KEY` or `SCRAPER_API_KEY` for harder-to-read boards such as Indeed.

- [ ] Paste a LinkedIn job URL (`/jobs/view/<id>`) → title, company and description found; “Found on LinkedIn” card appears.
- [ ] Paste a Jobberman URL → title, company and description found.
- [ ] Paste an ATS URL (Greenhouse, Lever, Ashby, Workable, SmartRecruiters) → job text found via the board API.
- [ ] Paste a URL without `https://` → still accepted.
- [ ] Paste a LinkedIn search page or an unfetchable link → clear error and automatic switch to “Paste description”.
- [ ] Indeed/Glassdoor/Workday links → clear paste fallback (or work when `FIRECRAWL_API_KEY` / `SCRAPER_API_KEY` is set).
- [ ] Paste a job description directly → kit generated.
- [ ] Results appear in 4 tabs: tailored CV, cover letter, match score, interview prep (5 questions with natural, editable answers and key points).
- [ ] Try all 3 tones: formal/friendly/confident.
- [ ] Edit a tab and click “Save edits” → changes persist after refresh.
- [ ] Copy tab works.
- [ ] Download produces a `.txt` file; the CV download omits the “Gaps to address” note while the preview still shows it.
- [ ] Dashboard lists past kits and “Tailor for another job” is available.
- [ ] Delete a past kit → confirmation appears → it disappears and stays gone after refresh.
- [ ] In-app **Feedback** opens from the dashboard/kit page, sends a note, and a row appears in Supabase `feedback`.
- [ ] `kit_generated` event appears in PostHog (if configured).
- [ ] `npm run typecheck` and `npm run build` pass.

## Testing Stage 2

Prereqs: Stage 1 env vars + AI key in `.env.local` (`ANTHROPIC_API_KEY` when `AI_PROVIDER=anthropic`, or `GEMINI_API_KEY` when `AI_PROVIDER=gemini`). In Supabase Storage, create a **private** bucket named `cvs`.

- [ ] Upload a text-based PDF CV → “CV ready for tailoring”, parsed summary shows name/skills/roles/education.
- [ ] Upload a DOCX CV → parsed and saved.
- [ ] Re-upload replaces previous file and updates parsed data.
- [ ] Invalid file type/oversized file shows a clear error.
- [ ] `profiles.cv_file_path`, `cv_file_name`, `cv_data`, `cv_parsed_at` are populated in Supabase.
- [ ] `cv_uploaded` event appears in PostHog (when configured).
- [ ] `npm run typecheck` and `npm run build` pass.

See [docs/deployment.md](docs/deployment.md) for Vercel deployment steps.
