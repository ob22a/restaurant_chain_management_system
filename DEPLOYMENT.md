# Deployment guide

## Prerequisites

- Docker Desktop (minimum **8 GB RAM** allocated to Docker/WSL2 for the full stack + `qwen2.5:1.5b` on CPU; **16+ GB RAM** or a GPU is recommended if switching to larger Ollama models such as `llama3.2:3b`)
- Optional for local process start-up: Java 21, Maven, Node.js 22, PostgreSQL, and Ollama with `qwen2.5:1.5b`

## Environment variables

Copy the example file and replace the placeholder secrets:

```bash
copy .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs access and refresh tokens |
| `JWT_EXPIRATION_MINUTES` | Access token lifetime in minutes (default `120`) |
| `JWT_REFRESH_EXPIRATION_DAYS` | Refresh token lifetime in days (default `7`) |
| `DB_USERNAME` / `DB_PASSWORD` | PostgreSQL credentials |
| `INTERNAL_SERVICE_SECRET` | Service-to-service order and payment calls |
| `PAYMENT_WEBHOOK_SECRET` | Simulated payment webhook checks |
| `CONFIG_GIT_URI` | GitHub config repository |
| `CONFIG_GIT_BRANCH` | Config repository branch |
| `FRONTEND_ORIGIN` | Allowed browser origin (`http://localhost:3000`) |
| `NEXT_PUBLIC_API_BASE_URL` | Gateway URL used by the frontend (`http://localhost:8090`) |
| `OLLAMA_CHAT_MODEL` | Chat model, default `qwen2.5:1.5b` |
| `OLLAMA_KEEP_ALIVE` | Server-side model retention in Ollama Docker container (default `-1`) |
| `OLLAMA_CHAT_KEEP_ALIVE` | Spring AI per-request `keep-alive` value (default `-1m`) |
| `OLLAMA_NUM_CTX` | Ollama context window size (default `2048`) |
| `SPRING_PROFILES_ACTIVE` | `dev` for local processes, `docker` for Compose |
| `OTLP_TRACES_ENDPOINT` | Jaeger OTLP traces URL (`http://jaeger:4318/v1/traces` in Compose, `http://localhost:4318/v1/traces` locally) |

## One-command start

```bash
docker compose up --build
```

Compose starts PostgreSQL, Jaeger, Ollama (`ollama-init` warmup), Config Server, Eureka, all six business services, the gateway, and the frontend. Port `8090` (gateway), `3000` (frontend), and `16686` (Jaeger UI) are published by default.

### Resource tuning & AI warmup

- **JVM memory caps**: `docker-compose.yml` configures `JAVA_TOOL_OPTIONS` per Java service (`-XX:+UseSerialGC` and `-Xmx144m`–`192m`, overrideable via `JAVA_TOOL_OPTIONS_*` environment variables) so the JVM stack fits cleanly alongside Ollama.
- **Ollama startup warmup**: `ollama` runs with `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`, and `OLLAMA_CONTEXT_LENGTH=2048`. The `ollama-init` container pulls `OLLAMA_CHAT_MODEL` if missing from `project_ollama_data` and warms it into memory (`--keepalive -1m`) before `ai-service` starts.
- **Switching models on stronger hardware**: Update `OLLAMA_CHAT_MODEL=llama3.2:3b` (or another pulled model) in `.env` and run `docker compose up -d --build ollama-init ai-service`.
- **Persistent volumes & caches**: PostgreSQL data stays in `project_pg_data`, Ollama models stay in `project_ollama_data`, and Maven/npm downloads use BuildKit cache mounts for faster rebuilds.

## URLs

| Surface | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Gateway | http://localhost:8090 |
| Swagger UI | http://localhost:8090/swagger-ui.html |
| OpenAPI JSON | `docs/openapi/*.json` in this repository |
| Postman collection | `docs/postman/Ferfer-Tera.postman_collection.json` |
| Jaeger UI | http://localhost:16686 |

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

1. Open http://localhost:16686 and select `api-gateway` in **Service**. (To switch between Light and Dark contrast themes in Jaeger, click **About Jaeger** in the top navigation bar — enabled via `docker/jaeger/ui-config.json`.)
2. Sign in on the frontend and open a branch menu or send a chat question.
3. Because `management.tracing.sampling.probability` is `1.0`, Eureka heartbeats and `/actuator/health` probes also emit traces. Filter out noise by selecting the user operation (`POST /api/v1/ai/chat`, `GET /api/v1/branches/{id}/menu`, etc.) or setting **Min Duration** (e.g. `10ms`), or copy the `X-Trace-Id` response header from browser DevTools Network tab and paste it into Jaeger's **Trace ID** lookup.
4. Confirm the trace links the `api-gateway` span through to downstream spans (`restaurant-service`, `ai-service`, `order-service`, etc.) and matches `[service,traceId,spanId]` in service logs (`docker compose logs <service>`).

*(For local non-container services sending traces to `http://localhost:4318/v1/traces`, run `docker compose -f docker-compose.yml -f docker-compose.observability.yml up --build` so port `4318` is published on the host.)*

## Config change demo

Change a non-secret value in the GitHub config repository (`CONFIG_GIT_URI`), then refresh the target service (`POST /actuator/refresh`) or restart it and confirm the updated value is applied (`refresh-rate: 60` on Config Server).

## Known limitations & operational notes

- **Small LLM accuracy (`qwen2.5:1.5b`)**: Tuned for 8 GB RAM / CPU-only hosts. Multi-object JSON scanning (such as `active: true` vs `false` across all 7 branches or min/max prices across all dishes) can occasionally produce mistakes; use `OLLAMA_CHAT_MODEL=llama3.2:3b` on 16+ GB RAM or GPU hosts when higher accuracy is needed.
- **Response & context caps**: `OLLAMA_NUM_CTX` defaults to `2048`, `num-predict` is capped at `256` tokens (long lists truncate), and unspecified branch menu questions default to branch `1` (`Ferfer Tera Bole`).
- **CPU inference latency**: Streaming answers on CPU take ~1–40s depending on length (`ai-service` uses a `5m` HTTP/async timeout).
- **Simulated payments**: Payment checkout and webhooks are simulated locally; no live payment provider is connected.
- **In-memory trace history**: Jaeger `all-in-one` stores traces in memory, so restarting the `jaeger` container clears older traces.
- **GitHub config access on startup**: `config-server` clones `CONFIG_GIT_URI` at startup (`clone-on-start: true`), requiring internet access on initial boot.

## Troubleshooting

- If the frontend cannot reach the API, confirm `api-gateway` is healthy on port `8090` and `NEXT_PUBLIC_API_BASE_URL` matches.
- If a service cannot read config, confirm `config-server` is healthy on port `8888` and `CONFIG_GIT_URI` is reachable.
- If chat fails or stalls on first boot, check `docker compose logs ollama ollama-init ai-service` — `ai-service` waits for `ollama` to be healthy and `ollama-init` to finish pulling/warming `OLLAMA_CHAT_MODEL`.
- If chat responses truncate mid-list, remember `num-predict` is capped at `256` tokens and branch-less menu queries default to Bole; ask for a specific category or dish.
- If Jaeger UI text contrast looks poor, click **About Jaeger** in the top bar and switch the UI theme (`Light` / `Dark`).
- If user traces seem buried under Eureka/health spans, search by the `X-Trace-Id` response header from the browser Network tab or filter by **Operation** / **Min Duration**.

## Teardown

```bash
docker compose down
```

Add `-v` to remove named volumes.
