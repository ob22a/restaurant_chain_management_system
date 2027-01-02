# Ferfer Tera Restaurant

[![CI](https://github.com/AAU-CTBE-SiTE/EAD-project-obssa-degefu-ugr-1131-16/actions/workflows/ci.yml/badge.svg)](https://github.com/AAU-CTBE-SiTE/EAD-project-obssa-degefu-ugr-1131-16/actions/workflows/ci.yml)

Ferfer Tera is a multi-branch restaurant system for browsing menus, placing pickup or delivery orders, running the kitchen desk, and asking a live assistant about dishes, hours, and orders.

## Architecture

```mermaid
flowchart LR
  Browser[Next.js frontend :3000] --> Gateway[API Gateway :8090]
  Gateway --> Auth[Auth service]
  Gateway --> Restaurant[Restaurant service]
  Gateway --> Customer[Customer service]
  Gateway --> Order[Order service]
  Gateway --> Payment[Payment service]
  Gateway --> AI[AI service]
  Auth --> AuthDb[(auth_service)]
  Restaurant --> RestaurantDb[(restaurant_management)]
  Customer --> CustomerDb[(customer_service)]
  Order --> OrderDb[(order_service)]
  Payment --> PaymentDb[(payment_service)]
  AI --> Ollama[Ollama]
  AI --> Restaurant
  AI --> Order
  Config[Config Server :8888] --> GitHub[GitHub config repository]
  Auth --> Config
  Restaurant --> Config
  Customer --> Config
  Order --> Config
  Payment --> Config
  AI --> Config
  Gateway --> Config
  Auth --> Eureka[Eureka :8761]
  Restaurant --> Eureka
  Customer --> Eureka
  Order --> Eureka
  Payment --> Eureka
  AI --> Eureka
  Gateway --> Eureka
  Gateway --> Jaeger[Jaeger]
  Auth --> Jaeger
  Restaurant --> Jaeger
  Customer --> Jaeger
  Order --> Jaeger
  Payment --> Jaeger
  AI --> Jaeger
```

All browser traffic goes through the gateway. Each business service owns its database. Config Server reads per-service files from the GitHub config repository.

## Features

### Platform & Infrastructure
- **Gateway-only API surface (`api-gateway` :8090)**: Single client entry point with JWT cookie/bearer validation, origin-restricted CORS (`FRONTEND_ORIGIN`), `X-Trace-Id` header propagation, and aggregated Swagger UI.
- **Service discovery & externalized config**: Eureka Server (`:8761`) for dynamic service registration and GitHub-backed Spring Cloud Config Server (`:8888`, refresh rate `60s`) with `dev` and `docker` profiles.
- **Database-per-service isolation**: Separate PostgreSQL databases (`auth_service`, `restaurant_management`, `customer_service`, `order_service`, `payment_service`), environment-injected secrets, DTO validation, and centralized exception handling.
- **Observability & tracing**: OpenTelemetry traces exported via OTLP (`1.0` sampling) to Jaeger (`:16686`), `traceId`/`spanId` structured log pattern, HTTP filter + AOP method timing (`common/observability`), and Spring Boot Actuator (`health`, `info`, `metrics`, `refresh`).
- **OpenAPI, Postman & CI**: Exported OpenAPI 3 specs in [docs/openapi](docs/openapi), runnable role-based [Postman collection](docs/postman/Ferfer-Tera.postman_collection.json), and GitHub Actions CI (`.github/workflows/ci.yml`) running Maven tests, Next.js production build, and Docker image builds.

### Business Services
- **Auth (`auth-service` :8082)**: Email/password registration and login with BCrypt password hashing, HttpOnly `access_token` JWT cookies + bearer token support, refresh token rotation (`7` days default), and role-based access (`CUSTOMER`, `STAFF`, `DRIVER`, `ADMIN`).
- **Branches & Menus (`restaurant-service` :8081)**: Seven seeded Addis Ababa branches (Bole, Kazanchis, Piassa, CMC, Sarbet, Bethel, Gerji) with opening hours, `active`/paused state, `occupancyLevel`, dine-in/delivery support, menu categories, dietary/spicy/availability flags, pagination, filtering, and admin management endpoints.
- **Customer Profiles & Saved Addresses (`customer-service` :8083)**: Customer profile updates and saved delivery addresses with latitude/longitude coordinates selected via an interactive Leaflet map.
- **Orders, Kitchen & Delivery (`order-service` :8084)**: Transactional pickup and delivery ordering, order history and cancellation, staff kitchen board transitions (`PENDING` -> `CONFIRMED` -> `PREPARING` -> `READY` -> `OUT_FOR_DELIVERY` -> `DELIVERED` / `COMPLETED` / `CANCELLED`), and dedicated driver delivery views.
- **Simulated Payments & Webhooks (`payment-service` :8085)**: Payment initiation, simulated hosted checkout (`/simulated-checkout`), staff payment inspection, and `PAYMENT_WEBHOOK_SECRET`-authenticated webhooks that update order payment status atomically.
- **Streaming AI Assistant (`ai-service` :8086 + Ollama)**: Token-by-token Server-Sent Events (SSE) streaming (`POST /api/v1/ai/chat`) and JSON query mode (`POST /api/v1/ai/query`), live branch/menu/order pre-grounding and Spring AI tool calls displayed inline with latencies, role-scoped order tools (`CUSTOMER` vs `STAFF`/`ADMIN`), topic/jailbreak guardrails, and automatic startup model warmup.

### Frontend (`frontend` :3000)
- **Next.js 15 / React 19 / Tailwind CSS / Zustand** application with protected routes, automatic token-aware navigation, persistent floating chat dock (`ChatDock`), full `/assistant` view, cart & checkout flow, order tracking, Leaflet address picker, kitchen desk (`/staff`), driver dashboard (`/driver`), and admin management (`/admin`).

## Known Limitations & Trade-offs

- **Default small local LLM accuracy (`qwen2.5:1.5b`)**: Docker Compose defaults to `qwen2.5:1.5b` with `JAVA_TOOL_OPTIONS` heap caps and single-model Ollama tuning so all 13 containers + Ollama fit inside an 8 GB RAM / CPU-only Docker Desktop host without swap stalls. Because 1.5B quantized models have limited reasoning capacity, the assistant can occasionally misread boolean flags or scan errors across large multi-object JSON lists (e.g., confusing `active: true` vs `false` or mixing up min/max prices across all dishes). On 16+ GB RAM or GPU hosts, set `OLLAMA_CHAT_MODEL=llama3.2:3b` (or larger) in `.env` for better accuracy.
- **AI context, output & branch-default bounds**: Ollama context is configured at `2048` tokens (`OLLAMA_NUM_CTX`) and responses are capped at `256` output tokens (`num-predict`), so listing an entire branch menu can truncate. Conversation history trims to recent valid turns (filtering failed/poisoned assistant replies), menu queries without a branch name default to branch `1` (`Ferfer Tera Bole`), and topic filtering uses keyword/pattern rules.
- **CPU inference speed**: Without GPU acceleration, streaming responses typically take 1–40 seconds depending on output length.
- **Simulated payments**: Payment checkout and webhook confirmation are simulated inside `payment-service` and do not integrate with a real external payment processor.
- **In-memory trace storage & background trace noise**: Jaeger runs `all-in-one` with in-memory storage (traces are lost when the `jaeger` container stops/restarts). With `1.0` trace sampling enabled, Eureka heartbeats and Actuator health checks also appear alongside API requests—filter by operation, `Min Duration`, or copy the `X-Trace-Id` response header to jump straight to a user request.
- **Startup internet dependency for Config Server**: `config-server` clones `CONFIG_GIT_URI` at startup (`clone-on-start: true`), so initial boot requires network access to GitHub.

## Quick start

```bash
copy .env.example .env
docker compose up --build
```

Open:

- Frontend: http://localhost:3000
- Gateway: http://localhost:8090
- Swagger UI: http://localhost:8090/swagger-ui.html
- Jaeger UI: http://localhost:16686
- OpenAPI JSON: [docs/openapi](docs/openapi)

If you also need host port `4318` exposed for local (non-container) services sending OTLP traces to Jaeger:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up --build
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for environment variables, hardware tuning, local process start-up, seeded users, tracing tips, and teardown.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Customer | customer@ferfertera.et | Customer123! |
| Staff | staff@ferfertera.et | Staff123! |
| Driver | driver@ferfertera.et | Driver123! |
| Admin | admin@ferfertera.et | Admin123! |

## Screenshots

### Home

![Home page with branch list](docs/screenshots/home.png)

### Branch menu

![Branch menu with dishes](docs/screenshots/menu.png)

### Account and delivery map

![Saved addresses with map selection](docs/screenshots/account-map.png)

### Assistant chat

![Assistant chat with tool calls](docs/screenshots/chat.png)

### Kitchen desk

![Kitchen desk with order columns](docs/screenshots/kitchen.png)

### Admin desk

![Admin desk for hours and occupancy](docs/screenshots/admin.png)

### Jaeger trace

![End-to-end Jaeger trace](docs/screenshots/jaeger.png)

## API docs

Open [Swagger UI](http://localhost:8090/swagger-ui.html) and pick a service from the definition list. Use **Authorize** and paste a JWT from login. Public branch and menu reads do not need a token.

Exported OpenAPI JSON:

- [docs/openapi/auth-service.json](docs/openapi/auth-service.json)
- [docs/openapi/restaurant-service.json](docs/openapi/restaurant-service.json)
- [docs/openapi/customer-service.json](docs/openapi/customer-service.json)
- [docs/openapi/order-service.json](docs/openapi/order-service.json)
- [docs/openapi/payment-service.json](docs/openapi/payment-service.json)
- [docs/openapi/ai-service.json](docs/openapi/ai-service.json)

Import [docs/postman/Ferfer-Tera.postman_collection.json](docs/postman/Ferfer-Tera.postman_collection.json). Run the folders from top to bottom. Each protected folder logs in as the role it needs. The collection covers public reads, customer and kitchen flows, catalog writes, role failures, payment webhooks, and the assistant.
