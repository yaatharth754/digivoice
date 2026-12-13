```markdown
# DigiVoice — Product Requirements Document

## Voice-First Retail Management System for Indian Small Businesses

| Field | Value |
|-------|-------|
| Product Name | DigiVoice |
| Version | 1.0 (Hackathon Prototype) |
| Document Type | Product Requirements Document (PRD) |
| Target Platform | Web (Mobile-first, Responsive) |
| Primary Users | Indian kirana owners, grocery retailers, small vendors |
| Languages | English, Hindi, Hinglish (code-switching) |
| Event | Scaler × Wispr Flow Hackathon |

---

## Table of Contents

1. Executive Summary
2. Problem Statement
3. Goals and Non-Goals
4. Target Users and Personas
5. User Stories
6. Functional Requirements
7. Voice Processing Pipeline
8. System Architecture
9. Data Model
10. Business Rules and Calculations
11. Order Lifecycle and State Management
12. Invoice and Billing
13. Email Delivery
14. Sales Queries and Analytics
15. Error Handling and Edge Cases
16. UI/UX Requirements
17. Accessibility Requirements
18. Performance Requirements
19. Security and Privacy
20. Testing Requirements
21. Success Metrics
22. Assumptions and Dependencies
23. Risks and Mitigations
24. Deliverables
25. Glossary

---

## 1. Executive Summary

DigiVoice is a voice-first retail management application designed for Indian small business owners who operate in noisy, fast-paced environments and have limited time for manual data entry. The application converts spoken instructions — in English, Hindi, or Hinglish — into validated, persistent business operations including order creation, product management, billing, invoicing, and analytics.

The core value proposition is eliminating the need for keyboard-based data entry in retail operations. A kirana owner can create customer orders, manage inventory, generate invoices, and query sales figures entirely through voice commands, while maintaining full control through confirmation prompts for sensitive actions.

The application is built as a web application using Next.js, Supabase, Gemini AI for language understanding, React PDF for invoice generation, and Resend for email delivery. It is designed to work on mobile browsers and desktop, with the voice input primarily driven by Wispr Flow dictation and supplemented by the Web Speech API for native microphone capture.

---

## 2. Problem Statement

Indian kirana stores and small grocery retailers process 10 to 30+ customer orders daily. Their current workflows rely on:

- Paper ledgers for tracking orders and payments
- Mental arithmetic for calculating totals, discounts, and taxes
- WhatsApp or phone calls for sending bills and invoices
- No systematic way to track sales, inventory, or customer history

This leads to calculation errors, lost orders, inability to provide formal invoices (which impacts GST compliance), and zero visibility into business performance.

Existing retail management software is either too complex (designed for large retailers), too expensive, or requires keyboard proficiency that many shop owners lack. Voice-based tools exist but do not support Hindi or Hinglish, which is how these users naturally communicate.

The gap: there is no lightweight, voice-first, multilingual retail management tool designed specifically for Indian small business owners operating in noisy environments with mixed-language speech patterns.

---

## 3. Goals and Non-Goals

### 3.1 Goals

- Enable complete order management through voice commands in English, Hindi, and Hinglish
- Provide accurate, deterministic billing calculations using integer-based arithmetic (no floating-point errors)
- Support multiple simultaneous customer carts with independent state
- Generate professional PDF invoices from finalized orders
- Deliver invoices via email with real delivery tracking
- Allow conversational sales queries backed by actual database records
- Maintain a complete audit trail of all voice commands and their outcomes
- Achieve sub-3-second response time from voice input to visible cart update (excluding network latency)
- Deliver a deployable, functional prototype suitable for live demonstration

### 3.2 Non-Goals

- Native mobile application (iOS/Android) — web only for this prototype
- Offline capability — requires internet connection
- Multi-shop management — one shop per account in prototype
- Payment processing — invoices are generated but payments are tracked as external events
- Inventory stock deduction — stock tracking is display-only, no automatic deduction
- Multi-user shop access — single owner per shop in prototype
- Custom voice model training — relies on pre-trained ASR and LLM capabilities
- Wispr Flow SDK integration — uses Wispr Flow as a system-level dictation tool only
- WhatsApp or SMS delivery — email only in prototype
- Advanced reporting or business intelligence — basic analytics only

---

## 4. Target Users and Personas

### 4.1 Primary Persona: Ramesh Kumar (Kirana Owner)

- Age: 35-50
- Location: Tier 2 or Tier 3 Indian city (e.g., Jaipur, Lucknow, Coimbatore)
- Languages: Hindi (primary), some English, heavy Hinglish usage
- Technical proficiency: Basic smartphone user, comfortable with WhatsApp, limited computer experience
- Device: Android phone (primary), occasionally a laptop
- Environment: Noisy shop, frequent interruptions, standing while using device
- Pain points: Time spent writing orders on paper, calculation errors, no formal invoices, no sales visibility
- Goal: Quick, error-free order processing while attending to customers

### 4.2 Secondary Persona: Anita Sharma (Grocery Store Chain Owner)

- Age: 28-40
- Location: Metro city (Mumbai, Delhi, Bangalore)
- Languages: English (primary), Hindi (fluent), some regional language
- Technical proficiency: Comfortable with web applications, uses digital payments
- Device: Laptop and smartphone
- Environment: Moderate noise, has staff who may also use the system
- Pain points: Managing multiple customer orders simultaneously, generating GST-compliant invoices, tracking sales across days
- Goal: Efficient multi-order management with professional invoicing

### 4.3 Tertiary Persona: Suresh Patel (Wholesale Vendor)

- Age: 45-60
- Location: Gujarat or Maharashtra
- Languages: Gujarati/Marathi (native), Hindi, some English
- Technical proficiency: Minimal, prefers voice over any other input
- Device: Basic Android phone
- Environment: Very noisy warehouse or market
- Pain points: Managing bulk orders with varying quantities and units, complex pricing with discounts
- Goal: Voice-only interaction that handles complex orders without manual intervention

---

## 5. User Stories

### 5.1 Order Management

- As a shop owner, I want to create a new customer order by speaking the customer's name so that I can start tracking their items immediately.
- As a shop owner, I want to add products to an order by saying their name and quantity so that I don't have to type while serving customers.
- As a shop owner, I want to switch between multiple customer orders without losing any items so that I can serve several customers in parallel.
- As a shop owner, I want to correct a mistake in a previous command (e.g., change quantity) so that I don't have to cancel and redo the entire order.
- As a shop owner, I want to undo my last action so that I can quickly fix errors without complex operations.
- As a shop owner, I want to hold an order and come back to it later so that I can pause and resume work as interruptions occur.
- As a shop owner, I want to mark orders by priority so that I can see which orders need attention first.

### 5.2 Billing and Invoicing

- As a shop owner, I want the bill total to be calculated automatically with taxes and discounts so that I never make arithmetic mistakes.
- As a shop owner, I want to generate a PDF invoice from a finalized order so that I can provide a formal bill to my customer.
- As a shop owner, I want to email an invoice to my customer so that they have a digital copy for their records.
- As a shop owner, I want confirmation before generating or sending an invoice so that I don't accidentally send wrong bills.
- As a shop owner, I want each invoice to have a unique sequential number so that my records are organized and GST-compliant.

### 5.3 Catalogue and Products

- As a shop owner, I want to add new products to my catalogue by voice so that I can build my product list without typing.
- As a shop owner, I want my products to remember Hindi and regional names so that I can speak naturally and the system understands.
- As a shop owner, I want to set default prices for products so that I don't have to say the price every time.

### 5.4 Queries and Analytics

- As a shop owner, I want to ask "How much did I sell today?" and get an accurate answer from my actual records so that I know my business performance.
- As a shop owner, I want to see my top-selling products so that I know what to stock.
- As a shop owner, I want to see pending orders at a glance so that I don't forget any customer.

### 5.5 Voice-Specific

- As a shop owner, I want to see what the system heard me say (transcript) so that I can verify accuracy.
- As a shop owner, I want to edit the transcript if the voice recognition made a mistake so that the correct command is executed.
- As a shop owner, I want clear visual feedback for each state (listening, processing, done, error) so that I know what is happening.
- As a shop owner, I want to be asked for clarification when my command is ambiguous so that the system doesn't guess wrong.

---

## 6. Functional Requirements

### 6.1 FR-01: Voice-Driven Product Operations

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-01.1 | System accepts voice input to add a product with quantity to the current cart | Critical |
| FR-01.2 | System accepts voice input to modify the quantity of an existing cart item | Critical |
| FR-01.3 | System accepts voice input to remove a product from the current cart | Critical |
| FR-01.4 | System accepts voice input to update quantity with explicit measurement units | Critical |
| FR-01.5 | System supports units: kg, g, litre, ml, piece, dozen, packet, box, bundle | Critical |
| FR-01.6 | System matches spoken product names against catalogue using exact match first, then fuzzy matching | Critical |
| FR-01.7 | System matches Hindi and regional aliases (e.g., chawal → rice, cheeni → sugar) | Critical |
| FR-01.8 | System prompts for missing quantities instead of assuming values | Critical |
| FR-01.9 | System prompts for missing prices when product is not in catalogue | Critical |
| FR-01.10 | System allows inline creation of products not in catalogue with price input | Important |
| FR-01.11 | System flags voice-created products as pending verification | Important |

### 6.2 FR-02: Deterministic Calculations

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-02.1 | System calculates line item totals as quantity multiplied by unit price | Critical |
| FR-02.2 | System applies per-item percentage discounts (0-100%) before tax | Critical |
| FR-02.3 | System applies configurable shop-level tax percentage after discount | Critical |
| FR-02.4 | System computes bill total as sum of line totals minus discounts plus taxes | Critical |
| FR-02.5 | System performs all monetary calculations using integer paise, never floating-point | Critical |
| FR-02.6 | System uses integer base units for quantities (grams for weight, ml for volume, pieces for count) | Critical |
| FR-02.7 | System rounds tax to nearest paise using integer arithmetic | Critical |
| FR-02.8 | System recalculates totals automatically whenever any cart item changes | Critical |
| FR-02.9 | System never uses LLM output for final calculated values | Critical |
| FR-02.10 | System displays all monetary values formatted as Indian Rupees with two decimal places | Important |

### 6.3 FR-03: Concurrent Customer-Order Management

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-03.1 | System maintains an independent cart for each customer order | Critical |
| FR-03.2 | System allows switching between active orders without losing any state | Critical |
| FR-03.3 | System preserves items, quantities, totals, customer details, and timestamps when switching | Critical |
| FR-03.4 | System displays an order switcher showing all active carts with customer name and total | Critical |
| FR-03.5 | System marks the currently active order visually | Critical |
| FR-03.6 | System supports a configurable maximum of concurrent carts (default: 5) | Important |
| FR-03.7 | System allows creating a new order from the switcher | Critical |
| FR-03.8 | System prevents adding items to a finalized or cancelled order | Critical |

### 6.4 FR-04: Priority Queues and Task Management

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-04.1 | System allows assigning priority levels: LOW, NORMAL, HIGH, URGENT to orders | Critical |
| FR-04.2 | System allows placing orders on hold and resuming them | Critical |
| FR-04.3 | System allows marking orders as pending | Important |
| FR-04.4 | System supports priority-sorted order queue view | Critical |
| FR-04.5 | System sorts by priority (URGENT first) then by creation time | Critical |
| FR-04.6 | System supports standalone priority tasks separate from orders (e.g., "call supplier") | Important |
| FR-04.7 | System allows marking tasks as completed | Important |
| FR-04.8 | System displays pending order count and priority breakdown | Important |

### 6.5 FR-05: PDF Invoice Generation and Email Delivery

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-05.1 | System generates PDF invoice from a finalized order | Critical |
| FR-05.2 | Invoice includes shop name, GST number, address, and contact details | Critical |
| FR-05.3 | Invoice includes customer name, phone, and email (if available) | Critical |
| FR-05.4 | Invoice includes all line items with product name, quantity, unit, unit price, and line total | Critical |
| FR-05.5 | Invoice includes discount breakdown and tax breakdown with label (e.g., GST 5%) | Critical |
| FR-05.6 | Invoice includes grand total in Indian Rupees | Critical |
| FR-05.7 | Invoice includes unique sequential invoice number in format: INV-YYYYMMDD-NNNN | Critical |
| FR-05.8 | Invoice includes generation date and time | Critical |
| FR-05.9 | Invoice generation is idempotent — generating twice for same order returns same invoice | Critical |
| FR-05.10 | System requires explicit user confirmation before generating invoice | Critical |
| FR-05.11 | System requires explicit user confirmation before sending invoice email | Critical |
| FR-05.12 | System validates email address format before sending | Critical |
| FR-05.13 | System attaches generated PDF to outgoing email | Critical |
| FR-05.14 | System tracks email delivery status: PENDING, SENT, DELIVERED, BOUNCED, FAILED | Critical |
| FR-05.15 | System displays actual delivery status and error messages accurately | Critical |
| FR-05.16 | System prevents duplicate email sends for same invoice and recipient | Critical |
| FR-05.17 | Invoice records are immutable once created | Critical |

### 6.6 FR-06: Persistence

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-06.1 | Product catalogue persists across sessions and devices | Critical |
| FR-06.2 | Transaction history stores all finalized orders with complete line-item detail | Critical |
| FR-06.3 | Voice command log stores raw transcript, edited transcript, detected language, parsed intent, extracted entities, execution status, and error messages | Critical |
| FR-06.4 | Voice command log stores timestamps for every command | Critical |
| FR-06.5 | Raw audio stored only with explicit user consent; default is not stored | Important |
| FR-06.6 | Email events store recipient, subject, status, provider message ID, and error details | Critical |
| FR-06.7 | All data is scoped to the authenticated shop owner (tenant isolation) | Critical |

### 6.7 FR-07: Conversational Sales Queries

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-07.1 | System accepts natural language sales questions in English, Hindi, or Hinglish | Critical |
| FR-07.2 | System extracts query parameters (date range, metric, product filter) using LLM | Critical |
| FR-07.3 | System executes parameterized SQL queries against the database for all sales data | Critical |
| FR-07.4 | System formats the database results into a natural language response using LLM | Critical |
| FR-07.5 | System uses exact numbers from database in responses — never estimates or hallucinates | Critical |
| FR-07.6 | System supports queries: revenue today/this week/this month, order count, top products, pending orders | Critical |
| FR-07.7 | System excludes unfinalized orders (DRAFT, ON_HOLD, PENDING) from completed sales totals | Critical |
| FR-07.8 | System supports date range filtering (today, yesterday, this week, this month, custom) | Important |
| FR-07.9 | System scopes all queries to the authenticated shop (no cross-tenant data access) | Critical |

### 6.8 FR-08: Correction, Cancellation, and Undo

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-08.1 | System supports "undo" to reverse the most recent cart modification | Critical |
| FR-08.2 | System maintains an undo stack of minimum 10 actions per cart | Important |
| FR-08.3 | System detects when a command is correcting a previous command (e.g., "actually make it 3 kilos") | Critical |
| FR-08.4 | Correction commands modify existing items rather than duplicating them | Critical |
| FR-08.5 | System supports "cancel this order" to discard the current draft cart | Critical |
| FR-08.6 | System requires confirmation before cancelling an order with items | Critical |
| FR-08.7 | System supports cancelling a command before execution (during AWAITING_CONFIRMATION state) | Critical |
| FR-08.8 | System preserves undo history after corrections for subsequent undo operations | Important |

---

## 7. Voice Processing Pipeline

### 7.1 Pipeline Overview

The voice processing pipeline consists of the following sequential stages:

**Stage 1: Speech Input**
The user provides voice input through one of two supported adapters. The first adapter is Wispr Flow, which operates as a system-level dictation tool and types recognized text into a focused input field within the application. The second adapter is the Web Speech API, which provides native browser-based microphone capture with explicit permission requests. Both adapters feed into the same downstream pipeline. The application does not assume any undocumented Wispr API or SDK exists.

**Stage 2: Transcription**
The raw transcript is captured and displayed in an editable text field. The user can verify accuracy, manually correct errors, and submit the corrected version. Both the original and edited transcripts are stored in the voice command log.

**Stage 3: Language Detection**
The system detects the language of the transcript: English, Hindi (Devanagari), romanized Hindi, or Hinglish (mixed). Detection informs the prompt construction for intent parsing but does not block execution if detection is uncertain.

**Stage 4: Intent Classification**
The transcript is sent to the Gemini LLM with a structured prompt that instructs it to classify the command into one of the defined intents. The supported intents are: CREATE_ORDER, ADD_ITEM, UPDATE_ITEM, REMOVE_ITEM, SWITCH_ORDER, HOLD_ORDER, SET_PRIORITY, GENERATE_INVOICE, SEND_INVOICE, QUERY_SALES, UNDO_ACTION, CORRECT_ACTION, CANCEL_ORDER, LIST_PRODUCTS, and NEEDS_CLARIFICATION.

**Stage 5: Entity Extraction**
Simultaneously with intent classification, the LLM extracts structured entities from the transcript: product name, quantity, measurement unit, unit price (converted to integer paise), discount percentage, customer name, customer phone, order identifier, priority level, email address, date range, and product category.

**Stage 6: Schema Validation**
The LLM output is validated against a Zod schema before any business logic executes. If validation fails, the system retries once with a more explicit prompt. If the retry also fails, the system displays the raw transcript and asks the user to rephrase.

**Stage 7: Context Resolution**
The validated command is enriched with contextual data: the current active order, the product catalogue (for fuzzy matching), the last five commands (for undo and correction detection), and any pending confirmations.

**Stage 8: Business Execution**
The resolved command is executed against the business logic layer: order service, cart service, billing service, or query service as appropriate. Financially sensitive or irreversible actions (invoice generation, email sending, order cancellation) require explicit user confirmation before execution.

**Stage 9: Database Persistence**
All state changes are persisted to Supabase with tenant isolation enforced through row-level security. Multi-step operations use database transactions to prevent partial writes.

**Stage 10: User Feedback**
The system provides visual feedback for every state transition: the transcript, parsed intent, extracted entities as labeled chips, execution result, and any error messages. The voice command is logged with full context for audit purposes.

### 7.2 Supported Intents

| Intent | Description | Confirmation Required |
|--------|-------------|----------------------|
| CREATE_ORDER | Start a new customer order/cart | No |
| ADD_ITEM | Add a product with quantity to current cart | No |
| UPDATE_ITEM | Change quantity or price of existing cart item | No |
| REMOVE_ITEM | Remove a product from current cart | No |
| SWITCH_ORDER | Switch active cart to a different customer order | No |
| HOLD_ORDER | Place current order on hold | No |
| SET_PRIORITY | Change priority of current or specified order | No |
| GENERATE_INVOICE | Create PDF invoice from finalized order | Yes |
| SEND_INVOICE | Email generated invoice to customer | Yes |
| QUERY_SALES | Ask a sales question answered from database | No |
| UNDO_ACTION | Reverse the most recent cart modification | No |
| CORRECT_ACTION | Modify a previous command's parameters | No |
| CANCEL_ORDER | Discard current draft order | Yes (if has items) |
| LIST_PRODUCTS | Show catalogue or available products | No |
| NEEDS_CLARIFICATION | Command is ambiguous; system needs more info | N/A (system-initiated) |

### 7.3 Entity Extraction Schema

The following entities are extracted from voice commands:

- **Product Name:** The spoken name of the product (e.g., "basmati rice", "chawal", "doodh"). Mapped to catalogue entries via exact match, fuzzy match, or alias lookup.
- **Quantity:** A positive number, either integer or decimal up to two places. Hindi number words are supported (ek=1, do=2, teen=3, chaar=4, paanch=5, chhe=6, saat=7, aath=8, nau=9, das=10, bees=20, pachees=25, pachaas=50, sau=100, hazaar=1000).
- **Measurement Unit:** One of kg, g, litre, ml, piece, dozen, packet, box, bundle. Hindi equivalents supported (kilo=kg, gram=g, liter=litre, piece=piece, dozen=dozen).
- **Unit Price:** Price per unit expressed in rupees, converted to integer paise during extraction (₹10.50 becomes 1050 paise).
- **Discount Percentage:** A number between 0 and 100.
- **Customer Name:** The spoken customer identifier.
- **Customer Phone:** A phone number if spoken.
- **Order Identifier:** Reference to a specific order for switch, hold, or priority operations.
- **Priority Level:** LOW, NORMAL, HIGH, or URGENT.
- **Email Address:** Recipient email for invoice sending.
- **Date Range:** Start and end dates for sales queries.
- **Product Category:** Category filter for product listing queries.

### 7.4 Error Handling in Voice Processing

| Error Scenario | Detection Method | System Response |
|---------------|-----------------|-----------------|
| Missing quantity for ADD_ITEM | Extracted quantity is null | Prompt: "How much would you like?" |
| Missing price for unknown product | Product not in catalogue and no price provided | Prompt: "What is the price per unit for [product name]?" |
| Ambiguous product name | Multiple fuzzy matches exceed threshold | Prompt: "Did you mean [option A] or [option B]?" |
| Contradictory command | ADD_ITEM for product already in cart with different quantity | Prompt: "[Product] is already in the cart at [existing quantity]. Would you like to update it to [new quantity] instead?" |
| Unsupported or unrecognized intent | Intent not in defined enum | Prompt: "I couldn't understand that command. Try saying 'add rice' or 'show pending orders'." |
| LLM output fails schema validation | Zod validation returns error | Retry once with explicit prompt. If retry fails, display raw transcript and ask user to rephrase. |
| Network failure during processing | API request fails | Display: "Connection lost. Your command was not executed. Please try again." Log error with full context. |
| Database write failure | Supabase query error | Display: "There was a problem saving your order. Please try again." Log error with full context. |
| Empty or whitespace-only transcript | Input validation | Display: "I couldn't understand that. Please try again." |
| Low confidence transcription | ASR confidence below threshold | Display transcript with low-confidence indicator and prompt user to verify before submitting. |
| Regional accent misrecognition | ASR returns unexpected transcript | User can edit transcript manually before submission; edit is logged. |
| Code-switching mid-sentence | Mixed language in single utterance | LLM prompt explicitly handles Hinglish; no language detection failure expected. |
| Background noise interference | ASR produces garbled output | User can edit or re-transcribe; system does not attempt to guess intent from garbled text. |

### 7.5 Confirmation Protocol

The system requires explicit user confirmation before executing any action classified as financially sensitive or irreversible:

- **Invoice Generation:** Confirmation prompt shows order summary and asks "Generate invoice for this order? Total: ₹X,XXX.XX"
- **Email Sending:** Confirmation prompt shows recipient email and asks "Send invoice to [email]?"
- **Order Cancellation:** Confirmation prompt shows item count and asks "Cancel this order with [N] items? This cannot be undone."

During the AWAITING_CONFIRMATION state, the user can:
- Confirm the action (voice or button click)
- Cancel the action (voice or button click)
- Edit parameters (e.g., change email address)
- Provide additional context (e.g., add a note to the invoice)

---

## 8. System Architecture

### 8.1 Architecture Overview

The application follows a modular layered architecture with clear separation of concerns:

**Presentation Layer:** Next.js App Router pages and React components using Tailwind CSS and shadcn/ui. Responsible for rendering the interface, capturing user interactions, and displaying state feedback.

**Voice Input Layer:** Two interchangeable speech input adapters (Wispr Flow text input listener and Web Speech API microphone capture) that produce raw transcripts for the downstream pipeline.

**AI Processing Layer:** Gemini LLM integration for intent classification, entity extraction, and natural language query parsing. All outputs are validated through Zod schemas before passing to business logic.

**Business Logic Layer:** Services for order management, cart operations, billing calculations, invoice generation, and analytics queries. This layer contains all deterministic business rules and is independent of the AI layer.

**Data Access Layer:** Supabase client wrappers with tenant isolation enforced through row-level security policies. All queries are scoped to the authenticated user's shop.

**Integration Layer:** Resend for email delivery, React PDF for invoice document generation, and Supabase Storage for PDF file hosting.

### 8.2 Technology Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend Framework | Next.js 14 (App Router) | Server-side rendering, API routes, file-based routing |
| UI Library | React 18 | Component-based interface |
| Language | TypeScript 5 | Type safety across all layers |
| Styling | Tailwind CSS 3.4 | Utility-first responsive design |
| Component Library | shadcn/ui | Accessible, customizable UI components |
| State Management | Zustand | Lightweight client-side state for cart and voice state |
| AI/LLM | Gemini Pro/Flash via @google/generative-ai | Intent parsing, entity extraction, query formatting |
| Schema Validation | Zod 3 | Type-safe validation of all LLM outputs and API inputs |
| Database | Supabase (PostgreSQL 15+) | Persistent storage with row-level security |
| Authentication | Supabase Auth | Email/password authentication with session management |
| PDF Generation | @react-pdf/renderer 3 | Server-side PDF invoice creation |
| Email Delivery | Resend 3 | Transactional email with PDF attachment |
| Deployment | Vercel | Serverless deployment with edge functions |
| Testing | Vitest, React Testing Library, Playwright | Unit, integration, and end-to-end testing |

### 8.3 Module Boundaries

Each module has a single responsibility and communicates through defined interfaces:

- **Speech Module:** Produces transcripts. Does not parse or execute.
- **AI Module:** Consumes transcripts, produces validated structured commands. Does not touch database.
- **Business Services:** Consume structured commands, perform calculations and state transitions, return results. Do not call LLM.
- **Data Layer:** Persists and retrieves data. Does not contain business logic.
- **Presentation Layer:** Renders state and captures input. Does not contain business logic or direct database access.

---

## 9. Data Model

### 9.1 Entity Overview

The database contains the following entities:

**Shops:** Represents a tenant (a single retail business). Contains owner reference, shop name, address, GST number, contact details, currency, tax configuration, invoice prefix, and logo. One shop per user in the prototype.

**Users:** Managed by Supabase Auth. Each user is linked to a shop through the shop's owner_id field.

**Products:** The product catalogue for a shop. Contains name, category, default unit, default price in paise, HSN code, stock quantity (display-only), and active flag. Unique constraint on (shop_id, name).

**Product Aliases:** Maps alternative product names (especially Hindi and regional terms) to canonical product entries. Contains the product reference, alias text, and language code.

**Customers:** Optional customer records for named orders. Contains name, phone, email, and address. Unique constraint on (shop_id, phone).

**Orders:** Represents a single customer transaction. Contains shop reference, optional customer reference, denormalized customer name and phone, status, priority, subtotal in paise, discount in paise, tax in paise, total in paise, notes, and finalized timestamp. Status is constrained to DRAFT, ON_HOLD, PENDING, READY, FINALIZED, or CANCELLED. Priority is constrained to LOW, NORMAL, HIGH, or URGENT.

**Order Items:** Line items within an order. Contains order reference, optional product reference, denormalized product name, quantity, unit, unit price in paise, discount percentage, line total in paise, tax percentage, and line tax in paise.

**Priority Tasks:** Standalone tasks separate from orders. Contains shop reference, title, description, priority, status, due date, and completion timestamp.

**Invoices:** Immutable billing records generated from finalized orders. Contains shop reference, order reference, invoice number (unique per shop), customer details, financial totals in paise, tax label and percentage, notes, and PDF URL. Unique constraints on (shop_id, invoice_number) and (order_id) to prevent duplicates.

**Voice Commands:** Complete audit log of every voice command. Contains shop reference, user reference, raw transcript, edited transcript, detected language, parsed intent, parsed entities as JSON, execution status, execution result as JSON, error message, confidence score, audio flag and URL, and associated order reference.

**Email Events:** Delivery tracking for sent invoices. Contains shop reference, invoice reference, recipient email, subject, status, provider message ID, error message, and sent timestamp.

### 9.2 Entity Relationships

- One user owns one shop (1:1)
- One shop has many products (1:N)
- One product has many aliases (1:N)
- One shop has many customers (1:N)
- One shop has many orders (1:N)
- One order has many order items (1:N)
- One order has at most one invoice (1:1, enforced by unique constraint)
- One invoice has many email events (1:N)
- One shop has many priority tasks (1:N)
- One shop has many voice commands (1:N)
- One voice command may reference one order (N:1, optional)

### 9.3 Data Integrity Rules

- All monetary values stored as integers (paise). No floating-point columns for money.
- All quantities stored as decimals with up to 3 decimal places (supports grams and millilitres).
- Foreign keys enforced on all references with appropriate ON DELETE behavior.
- Cascade delete from shop to products, orders, tasks, and voice commands.
- RESTRICT delete on orders referenced by invoices (cannot delete an order that has an invoice).
- SET NULL on product references in order items if product is deleted (preserves order history).
- CHECK constraints on status and priority enum values.
- CHECK constraints on quantity > 0 and unit_price_paise >= 0.
- CHECK constraints on discount_percent between 0 and 100.
- UNIQUE constraint on invoice_number within shop scope.
- UNIQUE constraint on order_id in invoices table (one invoice per order).
- Timestamps (created_at, updated_at) on all entities.

---

## 10. Business Rules and Calculations

### 10.1 Money Calculation Rules

All monetary calculations use integer paise as the base unit. The Indian Rupee symbol and decimal display are presentation concerns only.

**Line Item Calculation:**
1. Compute line total: multiply quantity by unit price, both in integer units, result rounded to nearest paise.
2. Compute discount: multiply line total by discount percentage, divide by 100, round to nearest paise.
3. Compute taxable amount: subtract discount from line total.
4. Compute tax: multiply taxable amount by tax percentage, divide by 100, round to nearest paise.
5. Compute line net: add tax to taxable amount.

**Bill Total Calculation:**
1. Sum all line totals to get subtotal.
2. Sum all discounts to get total discount.
3. Sum all line taxes to get total tax.
4. Compute grand total: subtotal minus total discount plus total tax.

### 10.2 Quantity Calculation Rules

Quantities use integer base units for precision:
- Weight: stored in grams (1 kg = 1000 g)
- Volume: stored in millilitres (1 litre = 1000 ml)
- Count: stored in pieces (1 dozen = 12 pieces)
- Packaged goods: stored in packets/boxes/bundles as integer counts

The display layer converts base units to human-readable format (e.g., 2000 grams displays as "2 kg").

### 10.3 Price Resolution Rules

When adding an item to a cart, the unit price is resolved in the following order:
1. If the product exists in the catalogue, use the product's default price.
2. If the voice command explicitly states a price, use that price (overriding catalogue price).
3. If neither is available, do not proceed — prompt the user for the price.

Prices are never guessed, estimated, or derived from any source other than explicit user input or catalogue records.

### 10.4 Tax Rules

- Tax percentage is configured at the shop level (single setting for all orders).
- Tax label is configurable (e.g., "GST", "VAT", "Service Tax").
- Tax is applied after discount calculation.
- Tax can be set to 0% for tax-exempt scenarios.
- Tax calculation is deterministic and uses integer arithmetic.

### 10.5 Discount Rules

- Discounts are per-line-item, expressed as percentage (0-100).
- Discounts are applied before tax.
- No bill-level discount in prototype (per-item only).
- Discount percentage of 0 means no discount.

---

## 11. Order Lifecycle and State Management

### 11.1 Order Status Values

| Status | Description | Editable Items | Can Generate Invoice |
|--------|-------------|---------------|---------------------|
| DRAFT | Active cart, items can be added/modified/removed | Yes | No |
| ON_HOLD | Paused, items preserved, can be resumed | Yes | No |
| PENDING | Waiting for something (e.g., customer decision), items locked but visible | No (view only) | No |
| READY | Finalized content, awaiting invoice generation | No | Yes |
| FINALIZED | Invoice generated, order complete | No | Already done |
| CANCELLED | Discarded, no further actions possible | No | No |

### 11.2 Allowed State Transitions

- DRAFT can transition to: ON_HOLD, PENDING, READY, CANCELLED
- ON_HOLD can transition to: DRAFT, PENDING, READY, CANCELLED
- PENDING can transition to: ON_HOLD, READY, CANCELLED
- READY can transition to: FINALIZED, ON_HOLD, PENDING
- FINALIZED is a terminal state (only invoice operations allowed)
- CANCELLED is a terminal state (no further operations allowed)

Invalid transitions are rejected with a clear error message.

### 11.3 Priority Levels

| Level | Value | Sort Order |
|-------|-------|-----------|
| URGENT | 4 | First |
| HIGH | 3 | Second |
| NORMAL | 2 | Third (default) |
| LOW | 1 | Fourth |

The priority queue view sorts by priority descending, then by creation time ascending (oldest first within same priority).

### 11.4 Cart Isolation Rules

- Each order maintains its own set of items, quantities, prices, and totals.
- Switching the active order does not modify any order's state.
- Adding items to order A never affects order B.
- The undo stack is per-order, not global.
- Voice commands execute against the currently active order unless an explicit order reference is provided.

---

## 12. Invoice and Billing

### 12.1 Invoice Number Format

Invoice numbers follow the format: INV-YYYYMMDD-NNNN where YYYYMMDD is the generation date and NNNN is a zero-padded four-digit sequence number within that day. Example: INV-20250715-0042.

The sequence number is determined by counting existing invoices for the same shop on the same day, plus one.

### 12.2 Invoice Content

The PDF invoice must include:
- Shop name, address, GST number, phone, and email (header)
- Invoice number and generation date/time
- Customer name, phone, and email (if available)
- Line items table: product name, quantity with unit, unit price, discount percentage, line total
- Subtotal
- Total discount amount
- Tax breakdown: tax label, tax percentage, tax amount
- Grand total in Indian Rupees
- Optional notes field
- Footer with shop details or terms

### 12.3 Invoice Immutability

Once an invoice is created:
- Financial fields cannot be modified.
- The order linked to the invoice cannot be deleted.
- The invoice cannot be regenerated (idempotent generation returns existing record).
- Corrections require cancelling the order and creating a new one (prototype limitation, documented).

### 12.4 Idempotent Operations

- **Invoice Generation:** If an invoice already exists for an order, generating again returns the existing invoice. The UNIQUE(order_id) constraint enforces this at the database level.
- **Email Sending:** If an email event with status SENT exists for the same invoice and recipient, sending again returns the existing event. Prevents duplicate emails.

---

## 13. Email Delivery

### 13.1 Email Content

The outgoing email includes:
- Subject: "Invoice {invoice_number} from {shop_name}"
- Body: A brief message with the shop name, invoice number, and grand total
- Attachment: The generated PDF invoice

### 13.2 Email Delivery Flow

1. User requests email sending (via voice or button).
2. System validates email address format.
3. System checks idempotency (has this already been sent?).
4. System requires explicit confirmation from the user.
5. System creates an email event record with status PENDING.
6. System calls Resend API with the PDF attachment.
7. On success: updates email event to SENT with provider message ID.
8. On failure: updates email event to FAILED with error message; displays accurate error to user.
9. System never claims an email was sent if the API call failed.

### 13.3 Email Failure Scenarios

| Scenario | Handling |
|----------|----------|
| Invalid email address | Rejected before sending with clear validation error |
| Resend API key missing or invalid | Email event marked FAILED; user informed of configuration issue |
| Resend API rate limit | Email event marked FAILED; user informed to retry later |
| Network timeout | Email event marked FAILED; user informed to retry |
| Recipient domain rejects email | Status may update to BOUNCED via webhook (future enhancement); current status shows SENT with note |
| PDF generation failed | Email not attempted; user informed of PDF error |

---

## 14. Sales Queries and Analytics

### 14.1 Supported Query Types

| Query Type | Example Voice Input | Data Source |
|-----------|---------------------|-------------|
| Daily revenue | "How much did I sell today?" | Sum of total_paise for FINALIZED orders today |
| Weekly revenue | "What were my sales this week?" | Sum of total_paise for FINALIZED orders this week |
| Order count | "How many orders did I have yesterday?" | Count of FINALIZED orders yesterday |
| Top products | "What are my top 3 products this week?" | Order items grouped by product, ordered by revenue |
| Pending orders | "How many pending orders do I have?" | Count of orders with status DRAFT, ON_HOLD, PENDING |
| Product-specific sales | "How much rice did I sell this month?" | Sum of quantity for specific product in FINALIZED orders |
| Category sales | "How much did I sell in dairy this month?" | Sum of revenue for products in specific category |

### 14.2 Query Processing Rules

1. The LLM extracts structured query parameters from the natural language question.
2. Parameters include: date range, metric type, optional product filter, optional category filter, and grouping preference.
3. A parameterized SQL query is constructed with the shop_id always included for tenant isolation.
4. The SQL executes against the database and returns raw numerical results.
5. The LLM formats the results into a natural language response.
6. The numbers in the response are copied directly from database results — the LLM never computes or estimates values.
7. Only FINALIZED orders contribute to revenue and sales totals.
8. DRAFT, ON_HOLD, PENDING, and CANCELLED orders are excluded from sales metrics.

### 14.3 Analytics Dashboard

The analytics dashboard displays:
- Today's revenue and order count
- This week's revenue and order count
- Top 5 products by revenue (current week)
- Pending order count with priority breakdown
- Recent invoices list
- A simple bar or line chart of daily revenue for the past 7 or 30 days

All dashboard data is computed from database queries, not from cached or estimated values.

---

## 15. Error Handling and Edge Cases

### 15.1 General Error Handling Principles

- Every error is logged with full context (user ID, shop ID, command, timestamp, error details).
- Every error is surfaced to the user with a human-readable message.
- No silent failures — the user always knows when something goes wrong.
- Network failures are distinguished from application errors in user messaging.
- Retry is available for transient failures (network, LLM timeout).
- Non-transient failures (validation, business rule violation) do not auto-retry.

### 15.2 Specific Error Scenarios

**Voice Input Errors:**
- Microphone permission denied: Display explanation and offer text input alternative.
- Browser does not support Web Speech API: Fall back to text input with Wispr Flow.
- ASR returns empty or garbled transcript: Display transcript for user review; do not auto-execute.
- ASR confidence is low: Display confidence indicator; suggest user verify before submitting.

**AI Processing Errors:**
- Gemini API key missing or invalid: Display configuration error; fall back to text input only.
- Gemini API returns malformed JSON: Retry once with explicit schema reminder; if retry fails, display raw response and ask user to rephrase.
- Gemini API returns valid JSON that fails Zod validation: Same retry protocol as above.
- Gemini API rate limit: Display rate limit message; suggest waiting and retrying.
- Gemini API timeout (no response within 10 seconds): Display timeout message; offer retry.

**Database Errors:**
- Supabase connection failure: Display network error; queue operation for retry if possible.
- Row-level security violation (user accessing another shop's data): Display access denied error; log for security audit.
- Foreign key violation: Display constraint error with explanation (e.g., "Cannot delete an order that has an invoice").
- Unique constraint violation: Check if this is expected (idempotent operation) or genuine conflict; handle accordingly.
- Transaction failure: Ensure all operations in the transaction are rolled back; display error to user.

**Email Errors:**
- Missing Resend API key: Display configuration error before attempting send.
- Invalid recipient email: Display validation error before attempting send.
- Resend API error: Display actual error message from Resend; mark email event as FAILED.
- PDF attachment failed: Display PDF generation error; email not attempted.

### 15.3 Edge Cases

| Edge Case | Expected Behavior |
|-----------|-------------------|
| Quantity of zero | Rejected with "Quantity must be greater than zero" |
| Negative price | Rejected with "Price cannot be negative" |
| Discount over 100% | Rejected with "Discount cannot exceed 100%" |
| Empty cart finalize | Rejected with "Cannot finalize an order with no items" |
| Adding item to finalized order | Rejected with "Cannot add items to a finalized order" |
| Invoice for draft order | Rejected with "Order must be finalized before generating invoice" |
| Sending invoice without generation | Rejected with "Generate invoice first before sending" |
| Duplicate product name in catalogue | Rejected with "Product already exists" |
| Switching to non-existent order | Rejected with "Order not found" |
| Undo with empty undo stack | Display "Nothing to undo" |
| Voice command with only filler words | Rejected with "I couldn't understand that. Please try again." |
| Concurrent modification of same order from two tabs | Last write wins; optimistic locking (updated_at check) in future |
| Very long product name (200+ chars) | Truncated in display; stored in full; validation limit at 200 chars |
| Special characters in product names | Supported; stored as-is; no sanitization that would alter Hindi text |
| Product with price of zero (free item) | Allowed; line total is zero; tax is zero |
| Order with only free items (zero total) | Allowed; invoice shows ₹0.00 total |

---

## 16. UI/UX Requirements

### 16.1 Interface States

The voice input area must display one of six distinct states at all times:

**IDLE:** Default state. Microphone icon in gray. Text: "Tap to speak or type your command." Background: white or light gray. No animation.

**LISTENING:** Active recording state. Microphone icon in red with pulsing animation. Text: "Listening..." Background: light red tint. The pulse animation must be clearly visible but not distracting.

**PROCESSING:** AI is analyzing the command. Spinner animation replacing microphone icon. Text: "Processing..." Background: light blue tint. Should not exceed 5 seconds without a timeout message.

**AWAITING_CONFIRMATION:** Command requires confirmation before execution. Question mark icon or confirmation prompt visible. Text: "Confirm to proceed." Background: light yellow tint. Confirm and Cancel buttons are prominent and keyboard-accessible.

**SUCCESS:** Command executed successfully. Checkmark icon. Text: "Done!" with brief description of what was done. Background: light green tint. Auto-transition to IDLE after 2 seconds.

**ERROR:** Command failed. X icon or error symbol. Text: Specific error message (not generic). Background: light red tint. Options to retry or edit are visible. Stays in error state until user takes action.

### 16.2 Layout Requirements

**Mobile (below 768 pixels):**
- Single column layout.
- Voice input fixed at the bottom of the screen, always accessible.
- Cart items scrollable area above voice input.
- Order switcher as horizontally scrollable chips at the top.
- Navigation through a hamburger menu or bottom tab bar.
- Minimum touch target size: 44×44 pixels for all interactive elements.

**Tablet (768 to 1024 pixels):**
- Two-column layout: cart on the left (60% width), voice input and order details on the right (40% width).
- Sidebar navigation collapses to icon-only mode.

**Desktop (above 1024 pixels):**
- Three-column layout: sidebar navigation (200 pixels), cart area (flexible), voice input and order panel (350 pixels).
- Full navigation labels visible in sidebar.

### 16.3 Key Interface Components

**Voice Input Area:**
- Persistent at bottom of screen on mobile, right panel on desktop.
- Microphone button with state-dependent icon and color.
- Editable transcript field (text input) showing raw or edited transcript.
- Parsed command preview showing intent and extracted entities as labeled chips.
- Action buttons: Edit, Confirm, Cancel, Re-process.
- Language indicator showing detected language.

**Order Switcher:**
- Horizontal list of active orders shown as chips or cards.
- Each chip shows customer name and current total.
- Active order is visually highlighted (border, background color).
- "New Order" button to create a new cart.
- Order count indicator.

**Cart View:**
- Table or list of line items with columns: product name, quantity, unit, unit price, discount, line total.
- Running totals at the bottom: subtotal, discount, tax, grand total.
- Action buttons: Hold, Ready, Finalize, Cancel.
- Priority selector (dropdown or segmented control).
- Empty state: "No items yet. Say 'add rice' to get started."

**Order Queue:**
- List of all orders sorted by priority then creation time.
- Each entry shows: customer name, item count, total, priority badge, status badge, time created.
- Click to switch to that order.
- Priority badges color-coded: URGENT (red), HIGH (orange), NORMAL (blue), LOW (gray).

**Invoice Preview:**
- Rendered PDF preview in browser (using iframe or embedded viewer).
- Download button.
- Send email button (with confirmation).
- Invoice details: number, date, customer, total.

**Analytics Dashboard:**
- Summary cards: today's revenue, today's orders, pending orders.
- Top products list with revenue and quantity.
- Simple chart of daily revenue for past 7 or 30 days.
- Recent invoices list.

### 16.4 Visual Design Principles

- Clean, uncluttered interface optimized for quick scanning.
- High contrast between text and background for readability in bright environments.
- Color coding for status: green (success/ready), yellow (pending/hold), red (error/urgent), blue (active/draft).
- Indian Rupee symbol (₹) used for all monetary displays.
- Dates displayed in DD/MM/YYYY format (Indian standard).
- Times displayed in 12-hour format with AM/PM.
- Font size minimum: 14 pixels for body text, 16 pixels for form inputs.
- Generous spacing between interactive elements for touch accuracy.

---

## 17. Accessibility Requirements

- All interface states are announced to screen readers through ARIA live regions with polite or assertive announcements as appropriate.
- The microphone button has an accessible label and role.
- All interactive elements are keyboard navigable: Tab to move, Enter to activate, Escape to cancel.
- Focus indicators are visible on all focusable elements.
- Color contrast ratio meets or exceeds 4.5:1 for normal text and 3:1 for large text.
- All form inputs have associated labels.
- Error messages are associated with their inputs through aria-describedby.
- The application does not rely solely on color to convey information (status is also conveyed through text and icons).
- Images and icons have alt text or aria-label attributes.
- The page has a logical heading hierarchy.
- Language attributes are set correctly for mixed-language content.

---

## 18. Performance Requirements

| Metric | Target | Measurement |
|--------|--------|-------------|
| Time from voice input to visible cart update | Under 3 seconds (excluding network) | End-to-end timing in browser |
| Time from voice input to AI parse response | Under 5 seconds | API route timing |
| Time from invoice request to PDF ready | Under 5 seconds | Server-side timing |
| Time from email request to Resend API response | Under 10 seconds | Server-side timing |
| Page initial load | Under 3 seconds on 4G connection | Lighthouse audit |
| Time to interactive | Under 4 seconds on 4G connection | Lighthouse audit |
| Database query response time | Under 200 milliseconds for standard queries | Supabase dashboard |
| Application bundle size | Under 500 KB gzipped (excluding fonts) | Build output analysis |
| Concurrent active carts supported | At least 5 per shop | Functional testing |
| Voice command log retention | All commands for the lifetime of the account | Database storage |

### 18.1 Performance Optimization Strategies

- Use Next.js server components where possible to reduce client-side JavaScript.
- Implement optimistic UI updates for cart operations (update immediately, persist in background).
- Cache product catalogue in client-side state after initial load.
- Use database indexes on all frequently queried columns (shop_id, status, created_at).
- Implement debouncing on voice command processing to prevent rapid-fire API calls.
- Use Supabase real-time subscriptions only where necessary (order status changes), not for every cart update.

---

## 19. Security and Privacy

### 19.1 Authentication

- All API routes require authentication via Supabase Auth JWT tokens.
- Unauthenticated requests are rejected with 401 status.
- Sessions are managed by Supabase Auth with automatic token refresh.
- Login and registration pages are the only unauthenticated routes.

### 19.2 Authorization and Tenant Isolation

- Row-level security (RLS) enabled on all database tables.
- Every query includes shop_id filtering enforced at the database level.
- The user_owns_shop helper function is used in all RLS policies.
- Users cannot read, modify, or delete data belonging to another shop even if they know the entity ID.
- The service role key (server-side only) is never exposed to the client.

### 19.3 Data Privacy

- Raw audio is stored only when the user explicitly consents; default is not stored.
- Voice transcripts are stored for audit purposes and are accessible only to the authenticated shop owner.
- Email addresses are stored only for invoice delivery purposes.
- Customer phone numbers are stored for order identification.
- No data is shared with third parties other than the explicitly required integrations (Gemini for AI processing, Resend for email delivery, Supabase for storage).
- Environment variables containing API keys are server-side only and never exposed to the client bundle.

### 19.4 Input Validation

- All API inputs are validated using Zod schemas before processing.
- All LLM outputs are validated using Zod schemas before business logic execution.
- SQL queries use parameterized statements to prevent injection.
- File uploads (if any) are validated for type and size.
- Email addresses are validated for format before sending.
- Quantities and prices are validated for positive values and reasonable ranges.

---

## 20. Testing Requirements

### 20.1 Unit Tests

**Billing calculations:**
- Line item total calculation with various quantities and prices
- Discount application (0%, 10%, 50%, 100%)
- Tax application (0%, 5%, 12%, 18%)
- Rounding behavior at paise boundaries
- Multi-item bill total aggregation
- Edge cases: zero price, maximum discount, zero tax

**Order state machine:**
- All valid transitions are allowed
- All invalid transitions are rejected
- Terminal states (FINALIZED, CANCELLED) cannot transition out
- Priority assignment for all four levels

**Cart operations:**
- Add item to empty cart
- Add item to cart with existing items
- Update item quantity
- Remove item from cart
- Undo add operation
- Undo update operation
- Undo remove operation
- Undo stack depth limit
- Cart isolation between orders

**Intent parsing:**
- Valid intent extraction for each supported intent
- Entity extraction accuracy for quantities, units, prices
- Hindi number word recognition
- Hindi unit word recognition
- Correction detection
- Ambiguity detection and clarification triggering
- Zod schema validation pass and fail cases

### 20.2 Integration Tests

- Complete order lifecycle: create → add items → modify → finalize → invoice → email
- Cart isolation: create two orders, add different items, switch between them, verify independence
- Invoice idempotency: generate invoice twice, verify same record returned
- Email idempotency: send invoice email twice, verify only one email event with SENT status
- Voice command logging: execute commands, verify log entries with correct data
- Sales query accuracy: create known data, query with NL, verify response matches database
- Authentication flow: login, access protected route, logout, verify access denied after logout

### 20.3 End-to-End Tests

- Voice order creation: simulate voice input, verify cart updates
- Multi-customer management: create multiple orders, switch between them
- Invoice generation and email: finalize order, generate invoice, send email
- Error scenarios: network failure, invalid input, permission denial
- Mobile viewport: verify responsive layout on mobile-sized screens
- Keyboard navigation: verify all interactive elements reachable via keyboard

### 20.4 Acceptance Test Matrix

The following acceptance tests must pass before the prototype is considered complete:

| ID | Scenario | Language | Expected Result |
|----|----------|----------|-----------------|
| AT-01 | Add product with quantity and price | English | Item added to cart with correct totals |
| AT-02 | Add product with Hindi product name | Hindi | Product resolved via alias, item added |
| AT-03 | Add product with Hinglish mixed command | Hinglish | Product resolved, quantity and unit extracted correctly |
| AT-04 | Correct previous quantity command | Hinglish | Existing item updated, not duplicated |
| AT-05 | Remove item from cart | English | Item removed, totals recalculated |
| AT-06 | Switch between two customer orders | English | Each cart retains its own items |
| AT-07 | Undo last cart action | English | Previous action reversed correctly |
| AT-08 | Add product not in catalogue without price | English | Prompt for price, does not proceed |
| AT-09 | Add product with ambiguous name | English | Prompt with clarification options |
| AT-10 | Finalize order | English | Confirmation shown, status changes to READY |
| AT-11 | Generate invoice | English | Confirmation shown, PDF generated, invoice number assigned |
| AT-12 | Send invoice email | English | Confirmation shown, email sent, status tracked |
| AT-13 | Query daily sales | English | Accurate number from database in response |
| AT-14 | Query sales in Hindi | Hindi | Response in natural language with accurate numbers |
| AT-15 | Set order priority to urgent | Hinglish | Priority updated, order appears first in queue |
| AT-16 | Hold order | English | Status changes to ON_HOLD, items preserved |
| AT-17 | Network failure during command | Any | Clear error message, no data corruption |
| AT-18 | Empty voice input | Any | Clear error message, no crash |
| AT-19 | Double-click generate invoice | English | Same invoice returned, no duplicate |
| AT-20 | Invoice with tax calculation | English | Correct tax amount using integer arithmetic |

---

## 21. Success Metrics

### 21.1 Functional Metrics

- At least 90% of acceptance tests pass on first run
- All 15 supported intents execute correctly
- All three languages (English, Hindi, Hinglish) are processed without errors in happy-path scenarios
- Invoice PDF generates with correct financial data matching database records
- Email delivery succeeds with actual Resend API integration
- Sales queries return numbers that exactly match database records
- No data corruption in any test scenario

### 21.2 Performance Metrics

- Voice input to cart update in under 3 seconds (excluding network)
- AI parse response in under 5 seconds
- Invoice PDF generation in under 5 seconds
- Email send initiation in under 10 seconds
- Page load under 3 seconds on simulated 4G

### 21.3 Quality Metrics

- Zero critical bugs (data loss, security vulnerability, calculation error)
- Zero mock implementations on critical paths (all integrations are real)
- All errors logged and surfaced to user (no silent failures)
- All API routes authenticated and tenant-isolated
- All LLM outputs validated before execution

---

## 22. Assumptions and Dependencies

### 22.1 Assumptions

- Users have a modern web browser (Chrome 90+, Safari 14+, Firefox 90+, Edge 90+).
- Users have an active internet connection.
- Wispr Flow is installed and configured on the user's device for dictation input.
- Users have basic English reading ability for interface labels (Hindi UI text is supplementary, not primary).
- A single shop owner uses the system at a time per browser session (no real-time multi-user collaboration).
- GST rates are configured manually by the shop owner (not fetched from government APIs).
- Product catalogue is populated by the shop owner (no bulk import in prototype).

### 22.2 Dependencies

| Dependency | Provider | Purpose | Risk Level |
|-----------|----------|---------|-----------|
| Supabase | Supabase Inc. | Database, authentication, storage | Medium — core infrastructure |
| Gemini API | Google | LLM for intent parsing and query formatting | Medium — external API, subject to rate limits and pricing |
| Resend | Resend Inc. | Email delivery | Low — simple API, well-documented |
| Wispr Flow | Wispr | System-level voice dictation | Low — optional input method, Web Speech API as fallback |
| Vercel | Vercel Inc. | Application hosting and deployment | Low — standard deployment platform |
| Web Speech API | Browser vendors | Native microphone capture | Low — progressive enhancement, graceful fallback |

### 22.3 External Service Limitations

- **Gemini API:** Subject to rate limits, pricing changes, and model availability. If unavailable, the application falls back to text input with manual command entry but loses AI-powered intent parsing.
- **Resend:** Subject to sending limits on free tier. If email delivery fails, the failure is reported accurately and the user can retry or share the PDF manually.
- **Web Speech API:** Not supported in all browsers (notably Firefox has limited support). The application detects support and falls back to text input.
- **Wispr Flow:** Requires installation on the user's device. Not available in the browser environment. The application provides a text input field that Wispr Flow can type into when active.

---

## 23. Risks and Mitigations

| Risk | Probability | Impact | Mitigation |
|------|------------|--------|------------|
| Gemini API fails or is unavailable during demo | Low | High | Implement text input fallback; cache last successful parse; test extensively before demo |
| Resend email delivery fails during demo | Medium | Medium | Show accurate error; demonstrate PDF download as alternative; pre-test with real email addresses |
| Voice recognition accuracy too low in Hindi | Medium | High | Provide editable transcript; test with actual Hindi speakers; use Web Speech API with hi-IN locale |
| Supabase free tier limits reached during demo | Low | Medium | Monitor usage; upgrade plan if needed; implement connection pooling |
| Vercel deployment issues | Low | High | Deploy early and often; test production build locally before deploying |
| LLM hallucinates product prices | Medium | High | Never use LLM for calculations; only for intent parsing; validate all outputs against Zod schema |
| Calculation errors due to floating-point | Low | Critical | Strict integer paise arithmetic; unit tests covering edge cases; code review |
| Security vulnerability in RLS policies | Low | Critical | Review all policies; test cross-tenant access attempts; use service role key only server-side |
| User cannot understand English interface | Medium | Medium | Add Hindi labels alongside English; use icons; test with actual target users |
| Demo environment network instability | Medium | High | Prepare offline demo script; cache critical data; have backup video recording of full flow |

---

## 24. Deliverables

### 24.1 Application

- Fully functional web application deployed on Vercel
- Responsive design working on mobile, tablet, and desktop
- All 15 voice intents implemented and tested
- Real integrations: Gemini AI, Supabase, Resend, React PDF
- No mock or stub implementations on critical paths

### 24.2 Database

- Complete SQL migration files (schema, RLS policies, indexes, seed data)
- Seed data including sample products with Hindi aliases for demonstration
- Database schema documentation with entity-relationship descriptions

### 24.3 Configuration

- Environment variable template with all required variables documented
- Setup instructions covering Supabase, Gemini, Resend, and Vercel configuration
- Deployment instructions for Vercel

### 24.4 Documentation

- This PRD document
- README with quick-start guide
- API route documentation (endpoints, request/response formats)
- Architecture overview document
- Test case documentation with expected results

### 24.5 Tests

- Unit test suite covering billing, cart, order state machine, and intent parsing
- Integration test suite covering complete order and invoice flows
- Acceptance test matrix with all 20 test cases documented
- E2E test scripts for critical user journeys

### 24.6 Demonstration Materials

- Scripted demo walkthrough covering all major features
- Sample data pre-loaded for realistic demonstration
- Fallback plan if external services fail during live demo

---

## 25. Glossary

| Term | Definition |
|------|-----------|
| Kirana | A small neighborhood grocery store in India |
| Paise | The smallest unit of Indian Rupee; 100 paise = 1 Rupee; all monetary calculations use integer paise |
| Hinglish | A code-switched blend of Hindi and English commonly spoken in India |
| ASR | Automatic Speech Recognition; technology that converts speech to text |
| LLM | Large Language Model; AI model capable of understanding and generating natural language |
| GST | Goods and Services Tax; India's unified indirect tax system |
| HSN | Harmonized System of Nomenclature; international product classification system used for GST |
| RLS | Row-Level Security; PostgreSQL feature that restricts row access based on user context |
| Zod | A TypeScript-first schema declaration and validation library |
| Idempotent | An operation that produces the same result when executed multiple times as when executed once |
| Tenant Isolation | Ensuring that data belonging to one customer (tenant/shop) cannot be accessed by another |
| Cart | An in-progress order with items being added, modified, or removed before finalization |
| Finalized | An order whose content is locked and ready for invoicing |
| Transcript | The text output of speech recognition representing what the user said |
| Intent | The action the user wants to perform (e.g., add item, generate invoice) |
| Entity | A specific data element extracted from a voice command (e.g., product name, quantity, price) |
| Wispr Flow | A system-level voice dictation tool that types recognized speech into any focused text field |
| Web Speech API | A browser-native API for speech recognition and synthesis |

---

*End of Document*
```