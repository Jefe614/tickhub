# TickHub

TickHub is a learning project for building an event ticketing system. It currently supports sports and other event categories, reserved seating, general-admission ticket tiers, staff event management, and temporary inventory holds.

## What is implemented

- Public event discovery and event detail pages.
- Events with reserved seats, optionally shown on the stadium map, or general-admission ticket tiers.
- Staff-only event and order management in the React admin dashboard.
- Optional event cover image uploads.
- Token-based customer authentication and event ticket orders.
- Ten-minute database-backed inventory holds, a customer cart view, and hold release.
- Checkout confirmation that converts active holds into orders and safely returns the same orders on a retry.
- Individual QR ticket codes and staff-only event check-in with duplicate-scan protection.

A cart hold reserves inventory temporarily; it is not a completed purchase until the customer confirms checkout. Checkout is currently a demo confirmation and does not process payments.

## Technology

- **Backend:** Django, Django REST Framework
- **Database:** PostgreSQL
- **Connection pooling:** PgBouncer
- **Cache and throttling:** Redis
- **Frontend:** React, Vite, Tailwind CSS
- **Load testing:** Locust
- **Local orchestration:** Docker Compose

## Run locally with Docker

Run these commands from the repository root in WSL:

1. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` if needed. It is intentionally ignored by Git. The example values are for local development only; replace them before any deployment.

2. Build and start the services:

   ```bash
   docker compose up --build -d
   ```

   Compose runs the database migration service before starting the Django web service.

3. Optionally add the sample event and reserved-seat inventory:

   ```bash
   docker compose exec web python manage.py seed
   ```

4. Create an administrator account:

   ```bash
   docker compose exec web python manage.py createsuperuser
   ```

   Mark other admin accounts as staff (`is_staff`) so they can use the React admin dashboard.

### Local URLs

- Customer site: <http://localhost:5173>
- Django API: <http://localhost:8000/api/>
- Django admin: <http://localhost:8000/admin/>
- pgAdmin: <http://localhost:5050>
- Locust: <http://localhost:8089>

The React development server proxies `/api` and `/media` requests to Django.

## Common development commands

Run the Django ticketing tests using PostgreSQL directly. The `POSTGRES_HOST=db` override is important because Django needs to create a test database, which should not go through PgBouncer:

```bash
docker compose exec -e POSTGRES_HOST=db web python manage.py test ticketing --keepdb
```

Apply migrations manually if needed:

```bash
docker compose exec -e POSTGRES_HOST=db web python manage.py migrate
```

Lint and build the frontend:

```bash
docker compose exec frontend npm run lint
docker compose exec frontend npm run build
```

Reset local demo orders and seat availability:

```bash
docker compose exec web python manage.py reset
```

**Warning:** the reset command deletes all orders and clears the Redis cache. Use it only with development data.

## Useful API routes

Customer event routes:

- `GET /api/events/`
- `GET /api/events/<event_id>/`
- `GET /api/events/<event_id>/seats/`
- `POST /api/seats/<seat_id>/hold/`
- `POST /api/ticket-types/<ticket_type_id>/hold/` with `{"quantity": 2}`
- `GET /api/cart/`
- `POST /api/checkout/` with `{"hold_ids": [1, 2]}`
- `DELETE /api/holds/<hold_id>/`
- `POST /api/seats/<seat_id>/buy/`
- `POST /api/ticket-types/<ticket_type_id>/buy/`
- `GET /api/my-orders/`
- `POST /api/admin/check-in/` with `{"ticket_code": "<uuid>", "event_id": 1}`

Staff event, order, and check-in routes are under `/api/admin/`. They require an authenticated staff user. Customer ticket codes are unique, unguessable UUIDs; the check-in API scopes each code to the selected event and refuses repeat check-ins.

## Images and local data

Event cover images are stored in the Compose `media` volume. PostgreSQL data is stored in `pgdata`. These are local development volumes; back them up before removing Docker volumes. For a multi-instance production deployment, use shared object storage for uploaded images.

## Load testing

Locust is available at <http://localhost:8089>. The load-test client reads `loadtests/tokens.txt`; create this file locally with valid test-user DRF tokens. It is excluded from Git. Use test data and a non-production environment when load testing.

## Learning roadmap

See [TODO_PROGRESS.md](./TODO_PROGRESS.md) for what is implemented and the next planned checkout milestones.
