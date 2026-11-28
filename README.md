# DigiVoice

DigiVoice is a voice-first retail counter for a single shop owner. It handles customer carts, catalogue aliases, order priorities, tasks, billing, invoices and sales queries in a Next.js application.

## Run locally

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Next.js. With empty environment settings, the app opens a sample kirana shop. Records persist in that browser profile. Clearing site data removes them. The microphone uses browser speech recognition where available. Typing, keyboard dictation and Wispr Flow use the same editable command field. Speech recognition may use the browser vendor's service. DigiVoice does not record audio.

## Deploy on Vercel

Import this repository as a Next.js project with Node.js 22. The checked-in Vercel configuration selects npm and the production build. Deploy with no variables for a browser-local demonstration. HTTPS enables microphone permission prompts in supported browsers.

For a private shop shared across devices, configure the following **server-side environment variables** in Vercel and redeploy. Use a separate database for preview deployments. Configure the values in the host dashboard or in a local `.env.local` file.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URI for a dedicated shop database, preferably a pooled connection with TLS. The database user needs permission to create and update the app tables. |
| `DIGIVOICE_OWNER_PASSWORD` | Strong password for the browser sign-in prompt. The username is `owner`. This deployment serves one owner and one shop. |
| `SMTP_HOST` | Outgoing server supplied by the mailbox provider. |
| `SMTP_PORT` | 465 for implicit TLS (default), or 587 for STARTTLS. |
| `SMTP_USER`, `SMTP_PASSWORD` | Mailbox credentials. Some providers require an app password or enablement of SMTP login. |
| `SMTP_FROM` | Sender address authorized by the mailbox provider. |

A new shared shop starts with a starter catalogue and empty order, invoice and email history. Set the shop identity, tax and invoice prefix in Settings, and review catalogue prices and stock before taking orders. Hosted mode keeps the shop snapshot in PostgreSQL. Each save checks its revision to prevent one device from overwriting another. If changes conflict, export the unsaved snapshot before reloading. The export is a JSON record for reconciliation.

## Try a complete sale

1. Enter `new order for Meera`.
2. Dictate `दो किलो चावल जोड़ो` or enter `add 2 kg basmati rice`. Review the transcript and run it.
3. Try `actually make it 3 kilos`, then `undo`. Open another cart and use `switch to Meera` to return.
4. Enter `finalize order` and confirm. Enter `generate invoice` and confirm again.
5. In Invoices, download the PDF. Enter the customer address and review the email action. Without SMTP, the app creates an editable .eml draft with the PDF attached. Open the file in a compatible desktop mail app, or attach the standalone PDF to a message.
6. Ask `aaj kitna becha?`, `top products this week` or `sales from 2026-11-01 to 2026-11-15`. Sales totals come from finalized orders.
7. Try `new product quinoa at 120 per kg` to add a catalogue entry for review. Use Order queue to manage standalone tasks and held orders.

## Email tracking

SMTP sending requires the shared database and owner password. The database reserves each invoice/recipient pair before transmission. A successful SMTP response records **Sent**. The app requests delivery and failure notifications when supported. To record **Delivered** or **Bounced**, export the mailbox delivery-status notification as an .eml file and import it in the invoice email trail. Receipt availability depends on the mail servers. An uncertain result stays pending to prevent an accidental duplicate. A downloaded draft carries no delivery status.

## Architecture

- The browser parses commands with deterministic rules, catalogue names and aliases. Unit conversions, line discounts, tax and totals use the billing module. The parser supports structured retail commands and common variations. It uses no LLM API.
- Browser-local mode uses localStorage. The hosted app uses PostgreSQL JSONB for the workspace and a separate mail table for durable send deduplication. It calculates sales answers from the loaded ledger. Each deployment/database represents a single tenant.
- `GET /api/workspace` returns the current revision and snapshot. `PUT /api/workspace` accepts the expected revision and snapshot, and returns HTTP 409 for a stale write.
- `POST /api/invoice-email` accepts an invoice ID, number, recipient and base64 PDF attachment. The owner must authenticate, and the invoice must already exist in the shared shop.
- The browser generates PDF files locally. Invoices snapshot the shop identity, items, prices and tax. Older browser records without a historical shop snapshot use the earliest available shop details.

## Verification

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite launches its own production server in local-demo mode. Set `CHROME_EXECUTABLE` to an existing Chrome executable to use that installation. The suite covers cart changes and undo, finalization, invoice idempotency, PDF and email-draft downloads, reload persistence, and navigation and scrolling at three viewport widths. Run `npm run start` to serve a completed build.
