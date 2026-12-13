# DigiVoice implementation report

## Current email workflow

Invoice email now opens a prefilled Gmail draft. The PDF is available for manual attachment, and sending happens in Gmail. Supabase Auth can use Gmail SMTP for confirmation and recovery emails. The earlier SMTP invoice submission results below describe the previous workflow.

After the Gmail change, the production build, TypeScript, five unit tests and seven local browser tests passed. The browser test captured Gmail's compose URL and verified its recipient, subject and invoice details. It also verified the PDF download and that opening Gmail leaves invoice email status unmodified. A separate local smoke test using hosted Supabase verified the sign-in page, the unauthenticated workspace response, and the Google OAuth redirect. Completing sign-in and creating records against the hosted database requires a valid pooler password.

## Audit and changes

- The hosted retail workspace previously had one Basic Auth identity. Supabase Auth now supports Google OAuth, email signup and verification, password login and recovery, session refresh, and sign-out. The application and protected API routes check the session server-side.
- The queue used a courier animation driven by cart size and an estimated time. Delivery tracking now creates a stable UUID for a saved, finalized order. Owners can look it up and review or advance a timestamped history. The update checks the previous status in the same database statement, which rejects stale submissions.
- Hosted invoice email previously took the browser's PDF attachment. It now renders the PDF server-side from the saved invoice. The workspace API validates invoice totals before saving, rejects duplicate invoice IDs, numbers and order references, and preserves issued invoices. The SMTP claim prevents repeat submissions to the same address. Acceptance by the mailbox is recorded as Sent. A matching delivery or bounce report can be imported.
- The dashboard task island positioned pointer listeners on a panel whose geometry changed during expansion. The interaction now uses a fixed-height wrapper with animated content drawn over the surrounding layout. The notification stack also honors an explicit collapse while the pointer or keyboard focus remains inside it.

## Changed areas

| Area | Files |
| --- | --- |
| Auth and ownership | `proxy.ts`, `app/login/`, `app/auth/callback/`, `lib/server/access.ts`, `lib/server/supabase.ts`, `app/page.tsx` |
| Workspace and tracking | `app/api/workspace/`, `app/api/tracking/`, `lib/server/workspace.ts`, `supabase/migrations/`, `lib/digivoice/store.tsx`, `lib/digivoice/tracking.ts`, and the queue and tracking views |
| Invoice email | `app/api/invoice-email/`, `lib/server/invoice.ts`, and the existing invoice workflow |
| Interface | Dashboard and app shell, Kokonut UI Status Island, Notification Stack, Profile Dropdown, and Particle Button |
| Deployment and checks | `Dockerfile`, `compose.yaml`, `.dockerignore`, `.env.example`, `app/api/health/`, `next.config.ts`, package manifests, Playwright config, and `tests/` |

The previous estimated courier card was removed from the queue view. Its component remains available in the repository.

## Supabase schema

The migration creates the private `digivoice` schema. Each workspace has an Auth user primary key, a JSONB retail ledger, and a save revision. Deliveries reference that workspace, have a globally unique tracking UUID and an owner/order unique constraint, and store chronological status history. Mail rows reference the workspace and use the owner, invoice and recipient as the primary key. Primary-key and unique constraints provide the indexes used for these lookups. The workspace save endpoint validates invoice references within the JSONB ledger.

Row-level policies apply the verified Supabase user ID to reads and writes. Server queries run in a transaction under the `authenticated` role. The legacy single-shop data stays separate. See the [setup and migration instructions](README.md).

## Kokonut UI

I reviewed the official component catalogue and installation docs, including AI Order Status, Status Island, Notification Stack, Account Menu, Particle Button and Receipt Printer. I reused the installed components and their existing Motion and Lucide dependencies. The login form now uses Particle Button for submission feedback, the profile menu offers sign-out as a regular action, and the dashboard components have the hover and collapse repairs. The delivery view uses the app's existing panel and button components with a chronological event list. The courier component's animated ETA did not have a persisted source in this workflow.

- [Kokonut UI documentation](https://kokonutui.com/docs)
- [Kokonut UI source](https://github.com/kokonut-labs/kokonutui)

## Verification

| Feature | Test performed | Result |
| --- | --- | --- |
| Google authentication | Supabase OAuth and callback integrated | Pending a configured Google client and hosted Supabase project |
| Email authentication | Real signup, confirmation email and PKCE callback, rejected password, successful recovery and login, logout and denied access after logout | Passed on the earlier isolated Supabase Auth and SMTP fixture |
| Supabase | Migration rerun, own records readable, second owner denied cross-owner reads, inserts and updates | Passed against PostgreSQL with Supabase Auth roles and policies |
| Delivery tracking | Create, reuse tracking ID, look up, advance status, reload history, reject malformed numbers and stale or invalid transitions | Passed on the earlier authenticated fixture |
| Billing | Billing unit tests, browser checkout, idempotent invoice creation, saved ₹199.50 total, invalid invoice total rejected | Passed |
| Bill-to-email | Generated attachment from saved invoice, SMTP acceptance, PDF text inspected, duplicate send reused the submission | Passed against the isolated SMTP mailbox. Production SMTP and recipient delivery remain pending |
| Hover interaction | Rapid pointer enter and exit, stable target after collapse and sustained hover | Passed in Chrome |
| Kokonut UI and UI layout | Auth submission feedback, dashboard interactions and all seven sections at 390, 850 and 1440 px | Passed in Chrome |
| Docker | Compose config validation | Passed. Container build and startup blocked by the missing Docker daemon on this machine |
| Production build | Next.js compilation and TypeScript checking | Passed |

The checked-in hosted regression script targets a disposable fixture. Its latest invocation could not connect because the earlier loopback test server had stopped. The equivalent browser journey had already completed against the earlier fixture. Further integration checks will use the hosted Supabase project supplied for this deployment.

## Production deployment

1. Apply the [Supabase migration](supabase/migrations/202611290001_shop.sql) to the intended project.
2. Set the project URL, publishable key, database connection and application URL in Vercel. Configure Google in Supabase and add the exact redirect URLs.
3. Configure Gmail SMTP in Supabase Auth and verify authentication mail and the Gmail draft workflow with authorized test recipients.
4. Deploy and check sign-in, password recovery, record isolation, tracking and invoice submission against the deployed URL. Run the container smoke test where Docker is available.

The [README](README.md) contains local commands, Docker startup and shutdown, environment variables, and callback setup.
