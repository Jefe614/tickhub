# TickHub progress

This file tracks implementation and learning milestones. "Implemented" does not necessarily mean the latest changes have been run through the full test suite.

## Implemented

- [x] General event model with categories, publication status, and a migration preserving existing football events and seats.
- [x] Reserved-seat inventory and general-admission ticket types.
- [x] Staff-only event management and order visibility.
- [x] Optional event cover image upload and persistent local Docker media storage.
- [x] Customer event discovery, event detail, ticket list, and event-type-aware ticket display.
- [x] Temporary inventory-hold model and APIs for seats and general-admission quantities.
- [x] Cart API, hold release, expiry-aware availability, and a customer cart page with countdown.
- [x] Checkout endpoint atomically validates selected holds, creates orders from snapshotted prices, and confirms holds.
- [x] Checkout retry returns the existing orders instead of creating duplicates.
- [x] Cart checkout confirmation and order-success state; payment is not processed.
- [x] Per-order unique ticket codes, QR display on My Tickets, and staff check-in with duplicate-scan protection.

## Verified checkout milestones

- [x] Apply outstanding migrations.
- [x] Run ticketing tests and frontend lint/build.
- [x] Confirm reserved-seat and GA checkout and view purchased tickets.
- [x] Test expired holds, competing buyers, and checkout retry behavior.

## Current step: validate ticket check-in

- [ ] Apply the ticket-code and check-in migration.
- [ ] Run ticketing tests and frontend lint/build.
- [ ] Confirm My Tickets shows a QR code for both reserved and general-admission orders.
- [ ] Scan a valid ticket for the selected event and verify a second scan is rejected.
- [ ] Confirm a staff account can check in tickets but a customer cannot.

## Later

- [ ] Integrate a payment provider; current checkout only confirms orders and does not collect money.
- [ ] Add an automated cleanup task for expired hold records if retention volume requires it.
- [ ] Add production media storage, deployment configuration, and operational monitoring.
- [ ] Run Locust against isolated test inventory and record throughput and oversell results.
