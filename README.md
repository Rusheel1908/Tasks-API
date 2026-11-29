# Tasks API

A REST CRUD API for tasks, built with TypeScript, Express and PostgreSQL, and run with Docker Compose.
Day 1 of a 30-day backend + Rust + Solana learning plan.

## Stack

- Node.js 20, TypeScript, Express 5
- PostgreSQL 16 (`pg` driver, raw SQL)
- zod for input validation
- vitest + supertest for tests
- Docker + Docker Compose

## Architecture

```
Client ──HTTP──> API container (Express, :3000) ──SQL──> Postgres container (:5432)
                                                              │
                                                       named volume (pgdata)
```

## Run it

```bash
docker compose up --build
```

- API: http://localhost:3000
- On first start, Postgres runs the SQL in `migrations/` to create the `tasks` table.
- Data is stored in the `pgdata` volume, so it survives `docker compose down`.
  (Don't use `down -v` unless you want to wipe the data.)

## Endpoints

| Method | Path | Description | Success | Errors |
|---|---|---|---|---|
| GET | `/health` | Health check | 200 | |
| GET | `/tasks` | List tasks. Query: `status`, `page` (default 1), `limit` (default 10, max 100) | 200 | 400 |
| GET | `/tasks/:id` | Get one task | 200 | 400, 404 |
| POST | `/tasks` | Create a task. Body: `title` (required), `description` | 201 | 400 |
| PUT | `/tasks/:id` | Replace a task. Body: `title`, `description`, `status` | 200 | 400, 404 |
| DELETE | `/tasks/:id` | Delete a task | 204 | 400, 404 |

`status` is one of `TODO`, `IN_PROGRESS`, `DONE`.

Errors use one JSON shape: `{ "error": "message" }`.

### Example

```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"learn postgres","description":"day 1"}'
```

## Tests

The tests use the real Postgres from compose, so start it first:

```bash
docker compose up -d db
npm install
npm test
```

Tests cover health, create, get one, 404, invalid id and validation failure.

## Database benchmark (1,000,003 rows)

I seeded 1 million rows and ran `EXPLAIN ANALYZE` on the queries the API runs:

```sql
INSERT INTO tasks (title, description, status, created_at)
SELECT 'Task ' || g, 'Description for task ' || g,
       (ARRAY['TODO','IN_PROGRESS','DONE'])[1 + (g % 3)],
       now() - (g || ' seconds')::interval
FROM generate_series(1, 1000000) AS g;
```

| Query | Plan | Time |
|---|---|---|
| By id | Index Scan (primary key) | 0.132 ms |
| `status = 'DONE' ORDER BY id LIMIT 10` | Index Scan on pkey + filter | 0.203 ms |
| `ORDER BY id LIMIT 10 OFFSET 900000` | Index Scan, 900,010 rows read | 183 ms |
| `COUNT(*)` | Parallel Seq Scan | 56 ms |
| `COUNT(*) WHERE status = 'DONE'` | Parallel Seq Scan | 65.7 ms |

### What I learned

- **`OFFSET` gets slower the deeper the page.** Postgres reads and throws away every skipped row. Keyset pagination (`WHERE id > last_id`) would fix it.
- **`COUNT(*)` scans the whole table.** The `total` field in the list response pays this cost on every request. Options: drop it, approximate it, or cache it.
- **An index isn't always the answer.** The status filter was fast because a third of the rows match, so Postgres finds 10 almost immediately.

## What I'd improve next

- Keyset pagination instead of `OFFSET`
- A cheaper way to get `total`
- A pagination test
- A multi-stage Dockerfile and secrets in env vars (Day 2)
