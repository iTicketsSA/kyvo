# Kyvo — Ubuntu AI Business OS
This branch prepares a manual ZAR expense handoff to Ubuntu Smart Books v2.6. It is **not a production subscription release**.

## Transfer
1. Sign in with your own Kyvo account. In Settings → Your data, set the desired date range.
2. Confirm all selected expenses are intended for the destination business's review. Download Smart Books JSON.
3. In Smart Books v2.6, sign in to the correct ZAR business as an authorised finance user and open Receipts → Import Kyvo. Do not upload to a different business.
4. Review each expense, attach original evidence, verify the business purpose, category and VAT, then approve through the existing accounting workflow.

The file is a local plaintext export, so keep it secure. It contains only IDs, dates, merchants, categories and integer ZAR cents; never credentials, account identity or receipt images. Exports fail rather than truncate beyond 5,000 expenses or 1.9 MB. The receiving application validates, deduplicates per business, and creates review-only receipts with zero inferred VAT and no journal posting. The offline file does not prove the origin or authenticity of a receipt; reviewers must verify supporting evidence.

## Development checks
Node 24: run `node --check kyvo-transfer.js` and `node --test kyvo-transfer.test.js`. GitHub Actions repeats these checks. The test suite exercises the format, date/currency/money validation, limits, mocked paginated ownership filters, CSV formula-injection handling and absence of a simulated raw-card checkout. Tests use synthetic data only.

## Launch gates (not yet completed)
- The Supabase service and schema were not inspected: client ownership filters are not database authorisation. Verify policies on expenses, subscriptions, profiles and receipt storage with two unrelated users, private buckets and signed URLs; confirm user identity, ID/date/currency schema and access-control behaviour in staging.
- No real subscription, billing, shared identity or business verification integration is activated. Do not market the proposed plan limits or verified trial as available. Checkout displays a preview and does not request payment details; enquiry form opens an email draft rather than claiming delivery.
- Confirm company/legal information, recipient mailbox and published plan terms before launch. Existing legal and contact text is not independently verified.
- Verify live browser journeys, accounting review and rollback, backups, monitoring, abuse controls, and trial enforcement across both modules before any production deployment. Do not enter real payment details in this preview.
