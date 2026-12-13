# DigiVoice

DigiVoice is a voice-first retail counter for a single shop owner. It handles customer carts, catalogue aliases, order priorities, tasks, billing, invoices and sales queries in a Next.js application.

## Run locally

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Next.js. With empty environment settings, the app opens a sample kirana shop. Records persist in that browser profile. Clearing site data removes them. The Commands microphone uses browser speech recognition where available. Typing, keyboard dictation and Wispr Flow use the same editable command field. Browser speech recognition may use the browser vendor's service.

## Digi AI

The microphone buttons open Digi AI. It answers shop questions and prepares allowlisted actions. Bills, stock changes, payments, delivery changes and other sensitive writes need an inline confirmation card before execution. The demo runs supported writes against browser storage; delivery tracking needs a signed-in shared shop. A shared shop sends writes through the authenticated Next.js API, which revalidates every tool name and argument, checks the workspace revision for snapshot writes and relies on owner-scoped row-level security.

For local Qwen, faster-whisper and Piper, run the companion engine on the same Windows PC:

```powershell
cd local-engine
.\start.ps1
```

See [local-engine/README.md](local-engine/README.md) for Ollama models, Piper voices, offline Whisper prefetch, Local Network Access and optional TLS setup. The engine binds to `127.0.0.1` only and never receives Supabase credentials.

Digi AI can use the loopback engine for transcription and Piper speech, but it no longer depends on it. When the engine is absent, microphone recordings go to the server's free Groq Whisper route and replies are spoken by the free online voice (British male English or male Hindi). Only text reaches the online voice; the Groq key stays on the server.

### Grounded free reader over shop records

For free-form questions that the instant counters do not cover, the app has a server-side retrieval-augmented path:

- One small document is built per shop record: shop profile, products, orders, invoices, customers with balances, payments, tasks, recent activity, a precomputed summary for today, yesterday, this week, this month and all time, and aggregate insight lines for dues, top customers, top products, categories, payment methods, bill statistics and open tasks.
- BM25 retrieval picks the matching records. This replaces the Chroma/embedding step in the reference PDF example, so no vector database and no second API key are needed.
- Groq receives only the retrieved lines plus the question. A strict prompt allows it to answer from those lines only, and the server rejects an answer that introduces a rupee amount or order/invoice code absent from the retrieved context.
- This path is read-only. It can return a message, never a tool call; stock changes, payments and bills still use the deterministic proposal and confirmation card.

Add a free Groq key on the server:

```sh
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-20b
```

`GROQ_API_KEY` is server-only and must never use a `NEXT_PUBLIC_` prefix. `GROQ_MODEL` is optional. The reader reports `503 rag_unconfigured` without a key, and the panel quietly falls back to the browser snapshot, the optional on-device model, or a clear setup reply. The public route caps the question length and payload size and applies a small per-network request limit because Groq's free quota is shared across the deployment. Groq's free tier here allows about 8,000 tokens per minute, so a rapid burst of questions can return `429 rag_rate_limited`; waiting roughly a minute recovers. News, weather and joke questions are declined without spending a request.

In a signed-in shop the route reads the workspace through owner-scoped row-level security. In `/demo` it validates the browser snapshot first. Only the matching records leave the server for Groq; the key never reaches the browser.

### On-device fallback for public visitors

A loopback engine cannot serve visitors on another computer. For those visitors Digi AI offers an optional on-device model: `Qwen2.5-0.5B-Instruct` running with WebGPU **inside the visitor's browser** through `@mlc-ai/web-llm`. The app injects a compact read-only snapshot of the shop, so the model answers from the same records the screens show. It can only propose the same allowlisted tools; every write still goes through the confirmation card and the existing local or authenticated executor.

- The model is opt-in. A visitor taps **Load on-device AI**, which downloads roughly 400 MB of model shards from Hugging Face once; WebLLM caches them in the browser. Digi AI never starts that download on its own.
- Common writes — stock changes, customer payments, bills and priority tasks — and common questions — sales, profit, dues, low stock, pending orders, product price/stock/margin, shop details, top products, categories and customers, payment totals by cash/UPI/card, bill counts, average and highest bills, tax, stock value, tasks and exact order/invoice lookups — are answered directly from the browser snapshot. They are instant, work before any download, and never invent a number.
- The Assistant tab understands the same cart and workflow commands as the Commands tab, such as `create a new cart for Rahul`, `creates an empty cart named Rahul`, `add 2 kg rice`, `remove rice`, `switch to Sunita` and `add 2 kg rice to Sunita ka cart`. Named carts also work with order-level commands like `hold Rahul order`, `mark Rahul ready`, `mark Rahul pending`, `resume Rahul order` and `cancel Rahul cart`; cancelling still asks for confirmation. These are routed through the same deterministic parser and executor before any model or RAG call, so opening, adding to, removing from and updating a cart never depends on a model.
- Otherwise the grounded free reader answers from the saved records when `GROQ_API_KEY` is configured. If it is not configured, or its free quota is busy, a loaded on-device model handles free-form questions.
- Anything else gets an honest, instant reply that says what is missing and points to the Commands tab. News, weather and joke questions get a "shop records only" reply with no sales or dues figures, and are never mistaken for a shop question. A reply that merely echoes the question is replaced with the same guidance.
- Unrecognised writes are never reported as done; the browser reply says nothing changed and points to the Commands tab.
- A loaded model reply is capped at a few short sentences. If generation takes longer than about 90 seconds, Digi AI stops it and suggests a shorter question or the Commands tab.
- WebGPU is required for the optional model. Without it the Assistant tab explains the limitation and points to the Commands tab; the grounded answers above still work.
- Speech input uses the local Whisper engine when it is running, then the server's free Groq Whisper route, then the browser recognizer. Speech output uses Piper on the owner's PC when available, then the free online voice, then browser speech. The online voice uses calm male voices — British English (`en-GB-RyanNeural`) and Hindi (`hi-IN-MadhurNeural`). The browser fallback prefers a natural British or Indian English male voice and a male Hindi voice. `₹`, `%` and record codes are turned into words instead of symbols.
- Nothing is sent to a paid AI API. The model files come from a public CDN. Shop records stay in the browser tab or authenticated workspace unless the free server reader is configured; it sends only the matching records to Groq.

To keep the local engine as the preferred path on the owner's PC, leave `NEXT_PUBLIC_DIGI_ENGINE_URL` and `NEXT_PUBLIC_DIGI_ENGINE_TOKEN` configured. For a public deployment, **omit both**: visitors then use the instant browser answers, the server-side grounded reader when `GROQ_API_KEY` is set, free online Whisper for voice input and the free online voice for replies. The optional on-device model remains available.

If the engine is unreachable, visitors can also use **Browser dictation** or the **Commands** tab.

## Public demo

Open `/demo` or enter `demo@digivoice.example` with password `DigiVoiceDemo2026!` on the sign-in page. The demo loads sample records in a separate browser workspace. It works before Supabase is configured and gives visitors their own copy of the sample shop.

## Deploy on Vercel

Import this repository as a Next.js project with Node.js 22. The checked-in Vercel configuration selects npm and the production build. Deploy with no variables for a browser-local demonstration. Add `GROQ_API_KEY` to enable free-form answers and free online voice input. HTTPS enables microphone permission prompts in supported browsers.

For a fully online shop, set these on Vercel:

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Server-only free Groq key. Powers grounded free-form answers and online Whisper voice input. |
| `GROQ_MODEL` | Optional Groq chat model. Defaults to the free-tier `openai/gpt-oss-20b`. |
| `GROQ_WHISPER_MODEL` | Optional transcription model. Defaults to `whisper-large-v3-turbo`. |
| `DIGI_ONLINE_TTS` | Optional. Set `off` to disable the free online voice and use only browser speech. |
| `DIGI_ENGLISH_ONLINE_VOICE` | Optional online voice name. Defaults to the British male `en-GB-RyanNeural`. |
| `DIGI_HINDI_ONLINE_VOICE` | Optional Hindi voice name. Defaults to the male `hi-IN-MadhurNeural`. |

Do **not** set `NEXT_PUBLIC_DIGI_ENGINE_URL` or `NEXT_PUBLIC_DIGI_ENGINE_TOKEN` on a public deployment. They point at the owner's PC and would make every visitor probe their own `127.0.0.1`.

The online voice uses Microsoft Edge's free Read Aloud service. It needs no key but is a best-effort service rather than an official API; if it is unavailable, replies fall back to the visitor's browser voice. Speech input uses Groq's free Whisper tier and falls back to the browser recognizer.

For Supabase sign-in and shared records, apply the [consolidated shop migration](supabase/migrations/20261210000100_shop_online.sql) using the Supabase SQL Editor or `supabase db push` in a linked project. It creates the schema, tables, RLS policies and grants, and is safe to re-run on a project that already applied the earlier migration. Configure these server-side variables on Vercel or in `.env.local`. Use a separate Supabase project or database for previews.

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Your public app origin, for example `https://shop.example.com`. Set the actual localhost origin during local development. |
| `SUPABASE_URL` | Your Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | The project publishable key. |
| `DATABASE_URL` | A TLS-enabled PostgreSQL URL for the same project. Use the transaction pooler for serverless deployments. The server login must be able to switch to the `authenticated` role. |

An existing Supabase project that already uses `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) can keep those names; the app accepts the publishable and anon key names interchangeably. Keep the key in a server-only variable too where possible.

The loopback engine variables are for local development only; leave them unset on Vercel.

### Verify the deployment

`GET /api/health` reports which free features are ready without revealing secrets:

```sh
curl -s https://your-app.example.com/api/health
```

```json
{
  "status": "ok",
  "features": {
    "demo": true,
    "supabaseAuth": true,
    "sharedShop": true,
    "groundedAnswers": true,
    "onlineVoiceInput": true,
    "onlineVoiceOutput": true
  }
}
```

- `supabaseAuth` needs both the project URL and key. `sharedShop` also needs a working `DATABASE_URL` and the applied migration.
- Sign in at `/login`, change a stock count, and open the same account on a second device. The revision and value should match.
- Ask a stock question in **Assistant**; the reply should cite saved records only. Ask a made-up product or invoice and it should decline rather than invent.
- Use the microphone and the speaker button; both should work over HTTPS, with browser fallbacks if the free services are busy.
- `onlineVoiceOutput` follows `DIGI_ONLINE_TTS`; set it to `off` to use only browser speech.

If `sharedShop` is false while sign-in works, check `DATABASE_URL` first: it must include the real database password and use the pooler for serverless hosting.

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

- The deterministic command parser uses retail rules, catalogue names and aliases, with no LLM API. Unit conversions, line discounts, tax and totals use the billing module.
- Browser-local mode uses localStorage. The hosted app uses PostgreSQL JSONB for the workspace and a separate mail table for durable send deduplication. It calculates sales answers from the loaded ledger. Supabase mode associates each workspace with an Auth user and applies owner-based row-level security.
- `GET /api/workspace` returns the current revision and snapshot. `PUT /api/workspace` accepts the expected revision and snapshot, and returns HTTP 409 for a stale write.
- The browser generates PDF files locally. Invoices snapshot the shop identity, items, prices and tax. Older browser records without a historical shop snapshot use the earliest available shop details.
- Digi AI sends validated allowlisted tool calls to `/api/digi-ai/action`. The endpoint rejects unconfirmed writes and stale revisions; there is no delete, SQL, shell, filesystem or HTTP tool. The local engine proposes actions but cannot write to Supabase.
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

The local engine has a separate test suite:

```powershell
cd local-engine
$env:DIGI_ENGINE_TOKEN="test-token"
.\.venv\Scripts\python.exe -m pytest -q
```

Those tests use a fake Ollama client and do not download models, load faster-whisper or synthesize audio. Measure real latency and voice quality on the target PC.

The hosted test uses a disposable local Supabase Auth service, PostgreSQL with the migration applied, and an SMTP sink that writes incoming messages as `.eml` files. Point `TEST_APP_URL` at the loopback app and set `TEST_MAIL_DIR` to the sink directory, then run `npm run test:hosted`. Run `tests/sql/owner-isolation.sql` against the disposable migrated database to verify tenant boundaries. See the [implementation and test report](IMPLEMENTATION.md) for results.
