# Deploying HireKit to Vercel

## 1. Supabase

1. Create a project at https://supabase.com/dashboard.
2. SQL editor → paste `supabase/schema.sql` → Run. Re-running is safe; run it again after pulling changes that add tables (for example the beta `feedback` table).
3. Authentication → Providers:
   - **Email**: on. Decide whether to require email confirmation. Both flows are supported.
   - **Beta tip:** while testing, turn **Confirm email** off for instant sign-in (or configure custom SMTP). With it on, testers must click the emailed link before they can sign in.
   - **Google**: on; add the Google OAuth client ID/secret. Add each deployment callback URL to Google's authorized redirects.
4. Authentication → Email Templates → Confirm signup: set the confirmation URL to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup` so email links use our confirm route. Use `type=magiclink` / `type=recovery` in those templates.
5. Authentication → URL Configuration:
   - Site URL: `https://your-domain.com`
   - Redirect URLs: `https://your-domain.com/**`, `https://<your-vercel-preview-domain>/**`
6. Storage: create a private bucket named `cvs` (used in Stage 2). Keep it **private**; files are uploaded server-side with the service role key.
7. Copy Project URL, anon key and service-role key into Vercel env vars.

## 2. Vercel

1. Push this folder to Git (GitHub/GitLab/Bitbucket).
2. Import the repo in Vercel; framework preset **Next.js** is detected automatically.
3. Add every variable from `.env.example` under Settings → Environment Variables (Production, Preview and Development as appropriate). `NEXT_PUBLIC_APP_URL` should be your production origin.
4. Deploy. Build command `npm run build`, output `.next`. CLI alternative: `npx vercel` to link the project, then `npx vercel --prod`.
5. Add your Vercel domain to the Supabase redirect URLs and to Google OAuth's authorized redirects.
6. Optionally attach a custom domain; update `NEXT_PUBLIC_APP_URL` and redeploy.

## 3. Payment providers (Stage 5)

- **Paystack**: create plans for monthly and 5-kit pack; set `PAYSTACK_MONTHLY_PLAN_CODE` / `PAYSTACK_FIVE_PACK_CODE`. Add webhook URL `https://your-domain.com/api/webhooks/paystack` and copy its signing secret.
- **Lemon Squeezy**: create the two products/variants, set store ID + API key, add webhook URL `https://your-domain.com/api/webhooks/lemon-squeezy` and copy the signing secret.

## 4. Analytics

Create a PostHog project; set the project API key and host for both client (`NEXT_PUBLIC_`) and server variables. Events: `signup`, `cv_uploaded`, `kit_generated`, `feedback_submitted`, `paywall_viewed`, `paid`.

Beta feedback is written to the `public.feedback` table by `/api/feedback`; read it in the Supabase Table Editor.

## 5. Security notes

- Only `NEXT_PUBLIC_*` variables are sent to the browser. Anthropic, Supabase service-role and payment secrets are read exclusively in route handlers/server components.
- All AI generation, webhook verification and paid export logic runs server-side.
- Row Level Security restricts each user to their own profile and kits; rate-limit and webhook tables are service-role only.

## 6. Post-deploy smoke test

- Open `/`, `/signup` and `/login` on the deployed domain.
- Sign up (or sign in), upload a CV, generate a kit from a pasted description, then open it from the dashboard.
- Delete a past kit and submit the in-app **Feedback** button.
- Confirm the row exists in Supabase `feedback` and that `signup`, `cv_uploaded`, `kit_generated` and `feedback_submitted` appear in PostHog.
