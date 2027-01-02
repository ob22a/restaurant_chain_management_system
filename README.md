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

## Required capabilities

- At least three Spring Boot services, with gateway-only client access
- Eureka discovery and GitHub-backed Config Server
- JWT authentication, BCrypt passwords, and role checks for customer, staff, driver, and admin
- CORS configured at the gateway for the frontend origin
- Secrets loaded from environment variables
- Database per service, DTOs, validation, and central error handling
- Pagination, filtering, and transactional order and payment updates
- Spring AI assistant grounded in live restaurant data, with tool calls shown in the chat
- OpenAPI documents and one Swagger UI on the gateway
- OpenTelemetry traces exported to Jaeger, with `traceId` in the logs
- Request timing through AOP and HTTP filters
- Actuator health and metrics
- Docker Compose start-up, `dev` and `docker` profiles, and GitHub Actions CI
- Next.js login, protected routes, role-aware screens, ordering workflow, and assistant chat

## Quick start

```bash
copy .env.example .env
docker compose up --build
```

Open:

- Frontend: http://localhost:3000
- Gateway: http://localhost:8090
- Swagger UI: http://localhost:8090/swagger-ui.html
- OpenAPI JSON: [docs/openapi](docs/openapi)

To open Jaeger during a trace walkthrough:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up --build
```

Jaeger UI: http://localhost:16686

See [DEPLOYMENT.md](DEPLOYMENT.md) for environment variables, local process start-up, seeded users, tracing, and teardown.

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
