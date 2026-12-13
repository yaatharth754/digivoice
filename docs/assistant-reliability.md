# DigiVoice Assistant reliability audit

## Execution paths

| Stage | Location and responsibility |
| --- | --- |
| App and user scope | Next.js App Router renders the React shop in `app/page.tsx` or `app/demo/page.tsx`. `lib/digivoice/store.tsx` owns the shop state and active cart. `components/digivoice/digivoice-app.tsx` mounts the Assistant and Commands tabs. |
| Voice capture | `components/digivoice/digi-ai.tsx` selects local faster-whisper when available, online Whisper when configured or browser dictation when both are unavailable. The Commands tab in `components/digivoice/voice-console.tsx` uses editable browser dictation. |
| Encoding | New `lib/digi-ai/recording.ts` owns one MediaStream, MediaRecorder, timer and chunk array per capture. It selects supported WebM/Opus, Ogg/Opus, MP4, WebM or WAV, requests mono 16 kHz as a preference, and reads actual track settings. Browser encoding can resample. Capture stops at 20 seconds. No AudioContext or microphone object URL is required by the app. Reply playback URLs are released on completion, replacement or unmount. |
| Upload | `lib/digi-ai/client.ts` and new `lib/digi-ai/transcription.ts` send a fresh multipart file with matching extension. The browser sets the boundary. Local requests use the existing pairing header and a 120-second timeout. Online requests use the same-origin route with a 60-second attempt deadline. |
| Server | `app/api/digi-ai/transcribe/route.ts` accepts one short file up to 20 MiB, forwards it to Groq's OpenAI-compatible audio transcription endpoint and defaults to whisper-large-v3-turbo. The public demo uses the same route. Groq credentials stay on the server. `lib/server/rate-limit.ts` implements a best-effort rolling window per forwarded client address per process. The app guard now allows 30 requests per minute. Provider and hosting limits apply independently. |
| Routing | The Assistant keeps the raw transcript in the conversation. `lib/digi-ai/butler-knowledge.ts` matches full phrases and applies Latin accent folding and homophone correction only inside cart grammar. `lib/digi-ai/butler-turn.ts` checks Customer 360 profiles, active orders and cart context. The original shop parser and approved tools handle other operations. Structured reads precede the grounded fallback in `lib/digi-ai/browser-brain.ts`, `lib/digi-ai/client.ts` and `app/api/digi-ai/ask/route.ts`. Recognized cart requests return before RAG. |
| Cart | A unique active cart is selected. A known customer without one gets an empty draft. Unresolved customers require explicit registration, and multiple matches require disambiguation. The Commands dispatcher in `lib/digivoice/store.tsx` also uses this resolution for simple named openings. Selection sets the active order and Counter view. The Assistant waits for the save loop before reporting success. Demo changes use localStorage. Shared changes use revision-checked PUT requests to `app/api/workspace/route.ts`. The existing authorization and tenant transaction boundary is `lib/server/access.ts`. |
| History | A bounded panel wraps the header, tab controls, a scrollable log and the composer. The log tracks a 48-pixel bottom threshold. ResizeObserver follows reflow while reading the newest message. Older positions remain accessible via wheel, touch, keyboard and a latest-message button. Session storage keys separate demo and verified owner history. Unidentified shared sessions keep history in memory only. Restoring messages never replays actions or restores a pending confirmation. |

## Diagnosed failures

- Cart grammar previously missed several variants and routed “Make a bill for” into invoice generation. Unknown customers could create draft orders and explicit new-cart requests skipped reuse. The new grammar treats that phrase as opening billing. Use “Generate the bill for” to request a confirmed invoice.
- The original online error string came from the browser fetch rejection path, including aborts. The server converted most upstream errors to 502, dropped retry timing, and imposed 20 requests per ten minutes per address. Shared addresses could exhaust that window early. The recorder released its UI lock before asynchronous finalization, reused mutable buffers and allowed overlapping permission requests. Stopping on unmount could still upload a partial file. No production trace identifies which condition caused the reported fourth-command incident.
- The desktop wrapper scrolled the entire panel, mobile history had no separate height bound, and unconditional scrollIntoView could move the page on every change. Messages were component-local and disappeared on unmount.

## Diagnostics and recovery

The microphone tooltip shows successful, failed and retried transcription counts for the current page. Browser console events `voice.session` and `voice.retry` carry identifiers, timings, MIME, size, available track settings, HTTP status and category. Successful session logs are development-only. Audio, credentials, transcripts and customer details are excluded from diagnostics.

Network failures and HTTP 500, 502 and 503 get at most two sequential retries with exponential jitter. Long server delays end the automatic retry loop. HTTP 429 blocks new uploads for Retry-After or 30 seconds. Authentication, permission, timeout, invalid input and oversize failures give actionable errors. Hiding the tab, switching to Commands, starting a new conversation, submitting typed input or unmounting cancels pending capture. A submitted business operation is independent of recording retries.

## Verification and reproduction

From the repository root, run `npm ci`, then `npm run dev` and open `http://localhost:3000/demo`. Register a test customer with “Add a new customer named Rahul” if absent. Open his cart, add rice, repeat the opening request, and check the contents and discount confirmation. For online speech the server needs GROQ_API_KEY. The existing local engine is an alternative when configured.

Run `npm test`, `npm run typecheck`, `npm run build`, then `CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm run test:e2e` on this Mac.

- New `tests/transcription.test.ts` exercises the client, actual Next route and a controlled upstream, including 50 uploads at simulated three-second intervals, throttling, invalid files, authentication, timeouts and service errors.
- New `tests/voice-reliability.spec.ts` exercises Chrome's MediaRecorder with generated audio, simulated denial and backgrounding, rapid presses, an injected fifth-upload 401 and 50 consecutive successes after recovery. It verifies independent WebM headers, reply counts and stopped tracks. The browser endpoint is intercepted for this test.
- `tests/butler.test.ts` and `tests/butler-utterances.json` cover routing, entities, context and changed billing semantics. `tests/digi-ai.spec.ts` covers the app, reload, scrolling and saved cart contents. `package.json` includes the transcription suite. The companion `docs/butler-conversations.md` documents command semantics.

Live Groq quota, real microphone quality, physical trackpad and mobile hardware, and a full working day remain field checks. The disposable hosted authentication and database stack was unavailable for this run. The local tests do not establish hosted tenant isolation or durability.
