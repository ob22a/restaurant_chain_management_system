# syntax=docker/dockerfile:1

FROM maven:3.9.9-eclipse-temurin-21 AS builder
WORKDIR /build
COPY pom.xml .
COPY common ./common
COPY services ./services
COPY infrastructure ./infrastructure
RUN --mount=type=cache,id=project-maven-m2,target=/root/.m2,sharing=locked \
    set -eu; \
    attempt=1; \
    while [ "$attempt" -le 5 ]; do \
      if mvn -B -Dmaven.test.skip=true \
        -Daether.connector.http.retryHandler.count=5 \
        -Daether.connector.connectTimeout=60000 \
        -Daether.connector.requestTimeout=180000 \
        package; then \
        exit 0; \
      fi; \
      echo "Maven build failed (attempt ${attempt}/5), retrying..."; \
      attempt=$((attempt + 1)); \
      sleep $((attempt * 10)); \
    done; \
    exit 1

FROM eclipse-temurin:21-jre-alpine
ARG MODULE
RUN apk add --no-cache wget \
    && addgroup -S appgroup \
    && adduser -S appuser -G appgroup
WORKDIR /app
COPY --from=builder /build/${MODULE}/target/*-SNAPSHOT.jar app.jar
RUN chown -R appuser:appgroup /app
USER appuser
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
