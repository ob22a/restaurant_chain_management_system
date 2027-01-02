# Deployment guide

## Prerequisites

- Docker Desktop
- Optional for local process start-up: Java 21, Maven, Node.js 22, PostgreSQL, and Ollama with `qwen2.5:1.5b`

## Environment variables

Copy the example file and replace the placeholder secrets:

```bash
copy .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs access tokens |
| `DB_USERNAME` / `DB_PASSWORD` | PostgreSQL credentials |
| `INTERNAL_SERVICE_SECRET` | Service-to-service order and payment calls |
| `PAYMENT_WEBHOOK_SECRET` | Simulated payment webhook checks |
| `CONFIG_GIT_URI` | GitHub config repository |
| `CONFIG_GIT_BRANCH` | Config repository branch |
| `FRONTEND_ORIGIN` | Allowed browser origin |
| `NEXT_PUBLIC_API_BASE_URL` | Gateway URL used by the frontend |
| `OLLAMA_CHAT_MODEL` | Chat model, default `qwen2.5:1.5b` |
| `SPRING_PROFILES_ACTIVE` | `dev` for local processes, `docker` for Compose |
| `OTLP_TRACES_ENDPOINT` | Jaeger OTLP traces URL, default `http://localhost:4318/v1/traces` |

## One-command start

```bash
docker compose up --build
```

Compose starts PostgreSQL, Config Server, Eureka, the business services, the gateway, the frontend, Jaeger, and Ollama. Only the gateway on port 8090 and the frontend on port 3000 are published.

PostgreSQL data stays in the `project_pg_data` volume. The Ollama chat model stays in `project_ollama_data`, and `ollama-init` pulls `qwen2.5:1.5b` only when that volume does not already contain it and warms it into memory. Maven and npm downloads are kept in BuildKit cache mounts so later image builds reuse them.

## URLs

| Surface | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Gateway | http://localhost:8090 |
| Swagger UI | http://localhost:8090/swagger-ui.html |
| OpenAPI JSON | `docs/openapi/*.json` in this repository |
| Postman collection | `docs/postman/Ferfer-Tera.postman_collection.json` |
| Jaeger UI | http://localhost:16686 after the observability overlay |

## API docs

1. Open http://localhost:8090/swagger-ui.html.
2. Choose Auth Service, Restaurant Service, Customer Service, Order Service, Payment Service, or AI Service.
3. Call `POST /api/v1/auth/login`, copy `token`, then click **Authorize** and paste the JWT.
4. Import the Postman collection and run its folders from top to bottom. Protected folders log in as the role they need.

## Seeded users

| Role | Email | Password |
| --- | --- | --- |
| Customer | customer@ferfertera.et | Customer123! |
| Staff | staff@ferfertera.et | Staff123! |
| Driver | driver@ferfertera.et | Driver123! |
| Admin | admin@ferfertera.et | Admin123! |

## Local process start-up

1. Start Config Server, then Eureka.
2. Start auth, restaurant, customer, order, payment, and AI services with `SPRING_PROFILES_ACTIVE=dev`.
3. Start the gateway.
4. In `frontend`, copy `.env.example` to `.env.local` and run `npm install` then `npm run dev`.
5. Start Jaeger if you want traces:

```bash
docker run -d --name ead-jaeger -p 16686:16686 -p 4318:4318 -e COLLECTOR_OTLP_ENABLED=true jaegertracing/all-in-one:1.76.0
```

## Tracing a request

1. Open Jaeger and choose `api-gateway`.
2. Sign in on the frontend and open a branch menu or send a chat question.
3. Find the matching trace. It should include the gateway span and the downstream service span.
4. Match the same `traceId` in the service logs.

## Config change demo

Change a non-secret value in the GitHub config repository, then refresh the service or restart it and confirm the new value is used.

## Troubleshooting

- If the frontend cannot reach the API, confirm the gateway is on port 8090 and `NEXT_PUBLIC_API_BASE_URL` matches.
- If a service cannot read config, confirm Config Server is healthy on port 8888 and `CONFIG_GIT_URI` is reachable.
- If chat fails, confirm Ollama is running and `qwen2.5:1.5b` (or your configured `OLLAMA_CHAT_MODEL`) is pulled.
- If traces are missing, confirm Jaeger is listening on port 4318 and the services were started after Jaeger.

## Teardown

```bash
docker compose down
```

Add `-v` to remove named volumes.
