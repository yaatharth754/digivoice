# DigiVoice retail workflows

## Demo walkthrough

1. Open Dashboard and read Digi’s daily briefing. In Assistant, ask “Why should I reorder Amul Taaza Milk?” or “Show my purchase list”. Insights has the full demand calculation and a downloadable list.
2. In Catalogue, open **Batches, expiry & reorder settings**. Choose milk, save the safety quantity, lead time and seasonal percentage. Receive a batch with a unique code, manufacture date, expiry, stock quantity and cost per selling unit. Use **Assign from undated stock** for goods already on the shelf.
3. In Counter, open **WhatsApp orders & deliveries**. Enter an Indian mobile number and check the matched name. Paste “Bhaiya, 2 kilo chawal, 1 kilo cheeni, 3 Maggi aur ek Amul butter bhej dena” or upload an audio file you have permission to transcribe. Upload sends audio to the configured online transcription service. Correct the transcript, review the matched items and total, then confirm.
4. Mark the cart ready. In Assistant, say “₹100 UPI, ₹20 cash, baaki udhaar” on a bill of at least ₹120. Check the proposed amounts, enter a UPI reference if available and confirm. The invoice dialog also supports manual cash, UPI, card and other amounts. Blank amounts leave the bill unpaid. The payment QR uses the configured shop UPI ID and amount. It stays disabled for the seeded demo ID.
5. Review the WhatsApp draft before sending it yourself. Mark the billed order dispatched and delivered in Counter. These statuses are shop records. No automatic inbox, courier or WhatsApp Business connection is required.
6. In Invoices, select the bill, record any remaining receipt and open the transaction history. To reverse a sale, select one or more whole lines and enter the reason. The credit first clears that invoice’s dues. Record the remaining refund after paying it externally. DigiVoice never moves money or verifies a bank transfer.
7. In Insights, check the day’s payment totals and open **Cash reconciliation**. Enter opening cash, cash payouts excluding already recorded refunds, and counted cash. Confirm only at closing time. Further cash receipts and cash refunds are blocked for that India calendar day.

## Accounting and inventory rules

- A draft does not reserve stock. Billing checks the full cart, including repeated products in different units. It consumes the earliest unexpired batches first and undated stock last. Goods are blocked starting on the expiry date in India. Blocked goods remain on the physical shelf until written off. Record waste against a batch with a quantity and reason.
- Original invoice lines and totals remain on the printed bill. Credit notes reverse entire selected lines. Net sales, GST, discounts and gross profit are restated on the sale date. Refunds affect the method and drawer on the refund date. Returns restore original batch allocations, so an expired return stays blocked. Damaged returns should be written off.
- Gross profit excludes tax. Batch costs or the current undated purchase cost are captured at sale. Missing historical costs remain unknown. Previously issued bills are not deducted from inventory retroactively. Reconcile physical opening quantities when upgrading.
- The invoice receipt form targets one invoice. Customer-wide collections go to the oldest outstanding bills first. Legacy unlinked receipts are allocated after explicit links for display. Duplicate UPI references are rejected. With no reference, separate partial receipts may legitimately be identical.
- Safety stock defaults to 10 stock units, delivery time to 2 days and seasonal adjustment to 100%. Daily demand uses 60% of the previous 7 complete days’ daily average and 40% of the previous 30 days’ average, multiplied by the seasonal setting. Missing days count as zero. Reorder at safety stock plus lead-time demand and target another 7 days of cover. Sparse histories can underestimate demand.
- Briefings flag stock expiring within seven days, yesterday’s sales deviations above 30% from the prior seven-day average, falling weekly margins, slow sellers and invoices still unpaid after seven days. The seven-day follow-up is a reminder, not a contractual due date.

## Acceptance checks

- [x] Local transaction tests cover batch allocation, blocking, waste, unit conversion, atomic failures, invoice allocation, credit reports, duplicate references, returns and snapshot consistency.
- [x] Chrome tests cover cart undo, split checkout, receipt and return persistence, stock controls, the briefing, message import, delivery status, QR rendering and cash closing.
- [x] Production build and TypeScript checks pass. Run `npm test`, `npm run typecheck`, `npm run build` and then `npm run test:e2e`. Set `CHROME_EXECUTABLE` if using installed Chrome.
- [ ] Hosted database acceptance requires an isolated auth, database and mail test stack. No production records were used.
- [ ] Browser audio tests use controlled responses. Live recognition accuracy, bank app interoperability and delivery of an external WhatsApp message need separate live acceptance.
