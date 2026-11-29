# DigiVoice

DigiVoice is a voice-first retail counter for a single shop owner. It handles customer carts, catalogue aliases, order priorities, tasks, billing, invoices and sales queries in a Next.js application.

## Run locally

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Next.js. With empty environment settings, the app opens a sample kirana shop. Records persist in that browser profile. Clearing site data removes them. The microphone uses browser speech recognition where available. Typing, keyboard dictation and Wispr Flow use the same editable command field. Speech recognition may use the browser vendor's service. DigiVoice does not record audio.

## Public demo

Open `/demo` or enter `demo@digivoice.example` with password `DigiVoiceDemo2026!` on the sign-in page. The demo loads sample records in a separate browser workspace. It works before Supabase is configured and gives visitors their own copy of the sample shop.

## Deploy on Vercel

Import this repository as a Next.js project with Node.js 22. The checked-in Vercel configuration selects npm and the production build. Deploy with no variables for a browser-local demonstration. HTTPS enables microphone permission prompts in supported browsers.

For Supabase sign-in and shared records, apply the [shop migration](supabase/migrations/202611290001_shop.sql) using the Supabase SQL Editor or `supabase db push` in a linked project. Configure these server-side variables on Vercel or in `.env.local`. Use a separate Supabase project or database for previews.

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Your public app origin, for example `https://shop.example.com`. Set the actual localhost origin during local development. |
| `SUPABASE_URL` | Your Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | The project publishable key. |
| `DATABASE_URL` | A TLS-enabled PostgreSQL URL for the same project. Use the transaction pooler for serverless deployments. The server login must be able to switch to the `authenticated` role. |

In Supabase Auth, enable Email and Google. Under URL Configuration, set **Site URL** to `APP_URL`, then allow `APP_URL/auth/callback` and `APP_URL/auth/callback?recovery=1`. Add equivalent localhost URLs only for environments you test. Keep the confirmation and reset templates using the Supabase confirmation URL for the PKCE flow. Open those links in the browser that started the request.

In Google Cloud, create a Web OAuth client. Add your Supabase project's `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI. Add the client ID and secret in the Supabase Google provider settings. If the consent screen is in testing mode, add the addresses you will use for verification. For local verification with the hosted Supabase project, use `APP_URL=http://localhost:3000` in `.env.local` and allow `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?recovery=1` in Supabase.

New accounts start with a starter catalogue and empty order, invoice and email history. Set your shop identity, tax and invoice prefix in Settings. Review starter prices and supply your stock counts.

Existing Basic Auth deployments can still use `DATABASE_URL` and `DIGIVOICE_OWNER_PASSWORD` with the two Supabase variables unset. Supabase accounts use a separate schema, so turning on Supabase has no automatic effect on prior shop records. Back up the legacy shop and explicitly map it to one owner before importing it.

### Open signup to visitors

- In Supabase **Authentication → Sign In / Providers**, enable **Allow new users to sign up** and keep email confirmation enabled. Configure Gmail SMTP in Supabase for confirmation and password reset emails to public addresses.
- For public Google sign-in, configure your production OAuth project as **External** and **In production** in Google Auth Platform → **Audience**. Complete the **Branding** setup and use the production app origin and Supabase callback. The production client allows Google accounts to sign in without adding them as test users.
- If sign-in succeeds but Shop storage reports a credentials error, replace the database password placeholder in `DATABASE_URL` with the actual Supabase PostgreSQL password and restart the app or redeploy. Use the full Transaction pooler URL from **Connect**. URL-encode reserved characters in the password portion.

### Docker

Install Docker Engine or Docker Desktop and Docker Compose v2. Add your runtime variables to `.env.local` when using Supabase. The app runs as an unprivileged user from a standalone Next.js build and uses the external Supabase services.

```sh
docker compose config --quiet
docker compose up --build
curl -fsS http://localhost:3000/api/health
docker compose down
```

The health endpoint checks the application process. Verify sign-in, a saved order, tracking and email separately to validate the external connections.

## Try a complete sale

1. Enter `new order for Meera`.
2. Dictate `दो किलो चावल जोड़ो` or enter `add 2 kg basmati rice`. Review the transcript and run it.
3. Try `actually make it 3 kilos`, then `undo`. Open another cart and use `switch to Meera` to return.
4. Enter `finalize order` and confirm. Enter `generate invoice` and confirm again.
5. In Invoices, enter the customer address and choose **Review Gmail draft**, then **Open Gmail**. The recipient, subject and invoice details are prefilled. Download the PDF and attach it in Gmail if needed before sending.
6. Ask `aaj kitna becha?`, `top products this week` or `sales from 2026-11-01 to 2026-11-15`. Sales totals come from finalized orders.
7. Try `new product quinoa at 120 per kg` to add a catalogue entry for review. Use Order queue to manage standalone tasks and held orders.

## Gmail

Invoice emails open as a draft in Gmail. The shop owner reviews and sends the message there. The app keeps the PDF available for download and keeps historical delivery receipts visible.

For signup confirmation and password reset email, enable 2-Step Verification on the sender's Google account and create a [Google app password](https://myaccount.google.com/apppasswords). In [Supabase Auth SMTP settings](https://supabase.com/docs/guides/auth/auth-smtp), enable custom SMTP and set the host to `smtp.gmail.com`, port to `465`, username and sender address to your full Gmail address, and password to the generated app password. Keep these values in Supabase.

## Architecture

- The browser parses commands with deterministic rules, catalogue names and aliases. Unit conversions, line discounts, tax and totals use the billing module. The parser supports structured retail commands and common variations. It uses no LLM API.
- Browser-local mode uses localStorage. The hosted app uses PostgreSQL JSONB for the workspace and a separate mail table for durable send deduplication. It calculates sales answers from the loaded ledger. Supabase mode associates each workspace with an Auth user and applies owner-based row-level security.
- `GET /api/workspace` returns the current revision and snapshot. `PUT /api/workspace` accepts the expected revision and snapshot, and returns HTTP 409 for a stale write.
- The browser generates PDF files locally. Invoices snapshot the shop identity, items, prices and tax. Older browser records without a historical shop snapshot use the earliest available shop details.

- Order queue includes a private delivery panel. It creates one persisted tracking number per finalized order and records valid transitions with database timestamps. Looking up a tracking number requires access to the owner's shop.

## Verification

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite launches its own production server in local-demo mode. Set `CHROME_EXECUTABLE` to an existing Chrome executable to use that installation. The suite covers cart changes and undo, finalization, invoice idempotency, PDF downloads and Gmail compose fields, reload persistence, and navigation and scrolling at three viewport widths. Run `npm run start` to serve a completed build.

The hosted test uses a disposable local Supabase Auth service, PostgreSQL with the migration applied, and an SMTP sink that writes incoming messages as `.eml` files. Point `TEST_APP_URL` at the loopback app and set `TEST_MAIL_DIR` to the sink directory, then run `npm run test:hosted`. Run `tests/sql/owner-isolation.sql` against the disposable migrated database to verify tenant boundaries. See the [implementation and test report](IMPLEMENTATION.md) for results.
