# DigiVoice voice architecture proposal

## Implementation and setup

The shared voice planner runs alongside the existing Commands parser and Assistant skills. Commands keeps transcript review and opens Assistant for plan review. Both use the same recorded audio transcription function. Browser dictation is preferred when no server or paired transcriber is available, with on-device Whisper recovery.

Set server secrets in .env.local for development or the hosting environment for deployment. Restart Next.js after changes. Use GEMINI_API_KEY and GEMINI_MODEL for Gemini. For Bedrock set AWS_BEARER_TOKEN_BEDROCK, AWS_REGION and BEDROCK_MODEL_ID to a Converse tool-capable model or inference profile available in your region. DIGIVOICE_LLM_PROVIDER selects gemini or bedrock when both are configured. DIGIVOICE_LLM_FALLBACK=true allows resubmitting the planning request to the second provider after failure. The default is false. No keys are exposed via NEXT_PUBLIC variables.

Run npm run benchmark:voice to compare configured live providers with six synthetic prompts per provider. This uses provider quota and evaluates plans without executing writes. The normal browser suite isolates provider credentials. The new /api/digi-ai/plan route accepts local development requests on loopback and requires owner access on hosted sites. Model requests contain the transcript, screen, relevant prior turns and up to nine matching record summaries. Only use providers approved for that shop's data.

### Execution scope

The tool schemas in lib/digi-ai/voice-tools.ts define supported operations. The client ranks relevant record summaries and the server retrieves tool definitions using the existing BM25 search. The client checks the returned plan again and stages shop changes against one snapshot. Confirmations expire after 90 seconds. Plans persist through the store's existing local or revision-checked /api/workspace save path. The older authenticated /api/digi-ai/action path continues to handle its original tools. The new planner uses the existing workspace authorization boundary. Its confirmation UI and local operation IDs provide client-side guards. Durable server-issued consent tokens and cross-device retry deduplication are still design targets.

The proposal below describes the broader target. Current limits include catalogue units from UNITS, full invoice-line returns, JSON section downloads, Gmail draft preparation and browser-mediated permissions. The benchmark requires credentials. Physical microphone acceptance and authenticated deployment testing are separate from the local suite.

## One command path

Both tabs send a final transcript or typed text to the same dispatcher. Commands retains transcript review. Assistant supports multi-turn conversation. Interim speech updates only change the preview. Give each utterance a stable ID so duplicate final events and retries can be recognized.

1. Capture once. Share the recorder and speech provider selection across both tabs. Prefer an available paired local engine, then a configured online transcriber, then on-device Whisper. Offer browser dictation for devices without a suitable recorder. Keep the original transcript alongside any edits. Show the model download and retry state.
2. Resolve exact commands locally when the target and parameters are unambiguous. Send other requests to a server-side planner. Include language, current screen, selected cart, recent resolved entities and the workspace revision. Keep credentials server-side.
3. Retrieve the permitted tools and relevant records. Have the model return a structured tool proposal, a clarifying question or a grounded answer. Only a tool result can produce a successful action message.
4. Resolve names against current records, check permissions, parse units and money, and validate the proposed arguments using the same schemas as the application. Ask for missing details. Preserve valid parameters across turns and expire the pending request when its target or shop changes.
5. Preview consequential writes with exact quantities, recipient or payment amount. A confirmation is bound to the user, shop, proposal arguments, revision and expiry. The model cannot supply consent. Execute through existing handlers.
6. Verify the result and report the actual state. For a save conflict show the current value and ask again. On a timeout look up the original operation ID before retrying. Persist the result and mutation together so retries cannot double-charge, duplicate orders or increase stock twice.

## Retrieval and planning

Generate a capability catalogue from the tool definitions in lib/digi-ai/tool-schemas.ts plus descriptions, examples in English, Hindi and Hinglish, required fields, permitted roles, confirmation policy and execution location. Filter by authorization before ranking. Start with keyword and alias matching over the small registry. Evaluate embeddings only if held-out paraphrases show missed tools. A separate vector service is unnecessary for the initial registry.

Use lib/digi-ai/rag.ts to retrieve relevant shop records for questions. Fetch current balances, prices and stock through business functions when planning or validating a write. Provide only necessary fields for the active shop. Treat retrieved text as data. The model selects a registered tool and its arguments. Application code owns every URL, SQL operation, permission and transaction.

Use a common provider adapter for [Bedrock Converse tool use](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.html) and [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling). Start with Gemini for the prototype, evaluate both against the same anonymized utterances, and choose a default using correct tool and arguments, clarification quality, latency and cost per completed action. Configure the Bedrock region and tool-capable model explicitly. Allow provider fallback during planning only, subject to the shop's data policy. Keep the selected provider for the duration of a tool conversation.

## Proposed tool bindings

| Example | Proposed tool and existing implementation | Verification |
| --- | --- | --- |
| Go to Counter | navigate → setView | Active screen is counter |
| Use dark mode | set_theme → next-themes setTheme | Resolved theme and persisted preference |
| Set my name to Asha | update_owner → updateShop | Saved ownerName. Clarify ambiguous names before changing shop or cart |
| Call this shop Asha Stores | update_shop → updateShop | Saved shop.name |
| Create Maya's cart | open_cart → createOrder or switchOrder | Active cart ID and customer match |
| Add 5 kg rice | add_items → applyDiscountAction | Saved line quantity, price and total. Use set_quantity for an explicit replacement |
| Add quinoa at ₹120 per kg with 8 kg in stock | create_product → catalogue service and stock receipt in one transaction | Unique product, 12000 paise per kg and 8 kg available |
| Show Maya's paid invoices | customer_history → buildCustomerProfiles and invoiceDues | Each invoice has zero outstanding |
| Record ₹200 UPI for Maya | record_customer_payment → collect | Confirm, then return payment ID and recalculated balance |
| Generate and email the bill | generate_bill → createInvoiceFor, then prepare Gmail draft | Invoice ID first. Report draft opening separately from delivery |

Extend this registry to all user-facing actions in Dashboard, Counter, Order queue, Catalogue, Invoices, Customers, Insights and Settings. Include discounts, holds, returns, exports, delivery updates, closing and reminders. Track each action with its handler, required arguments, confirmation policy, success condition and test. Browser permissions and third-party send dialogs may require a user gesture.

## Execution boundaries

- UI actions run in the browser. Confirm the resulting view, preference or selected record.
- Demo actions use the local store and verify persistence. Shared actions use the authenticated /api/digi-ai/action route, ownerAccess, inShop and revision checks. Keep one writer per operation. Adopt the returned snapshot after server execution.
- For multi-step requests, validate dependent steps together. Commit related shop writes atomically. Run external actions after commit and report partial completion explicitly. Retry only the failed step.
- Record operation ID, tool, status, revision, duration and error category. Exclude raw audio, secrets and unnecessary customer data.

## Release gates

1. Inventory every UI action and test its result in both tabs. Include cancellation, stale confirmations, denied permissions, name collisions, unsupported requests and repeated final speech events.
2. Compare both models on the existing Butler corpus and new real speech samples. Run in proposal-only mode until wrong-target writes, unconfirmed sensitive actions and false success messages are eliminated in the acceptance suite.
3. Enable verified UI actions and reads, then reversible cart changes, then confirmed transactions. Exercise local and authenticated shops separately. Test actual microphones, accents and background noise on desktop and mobile.
