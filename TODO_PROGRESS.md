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

## Current step: validate inventory holds and cart

- [ ] Apply outstanding migrations with `docker compose exec -e POSTGRES_HOST=db web python manage.py migrate`.
- [ ] Run `docker compose exec -e POSTGRES_HOST=db web python manage.py test ticketing --keepdb`.
- [ ] Run frontend lint and production build.
- [ ] Manually test seat and GA reservations as two different users; confirm the second user cannot take held inventory.
- [ ] Confirm expired holds leave inventory available and the cart refreshes to remove expired items.

## Next: checkout confirmation

- [ ] Add a checkout endpoint that accepts the current user's active hold IDs.
- [ ] In one database transaction, revalidate holds, create orders from the captured prices, and mark holds confirmed.
- [ ] Reject expired, released, or another user's holds; avoid creating partial orders.
- [ ] Add API tests for successful checkout, expired holds, duplicate requests, and competing buyers.
- [ ] Replace the cart's checkout placeholder with confirmation and show purchased tickets.

## Later

- [ ] Add payment-provider integration after checkout and inventory confirmation are reliable.
- [ ] Add an automated cleanup task for expired hold records if retention volume requires it.
- [ ] Add production media storage, deployment configuration, and operational monitoring.
- [ ] Run Locust against isolated test inventory and record throughput and oversell results.
