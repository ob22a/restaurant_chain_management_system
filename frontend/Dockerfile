# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=project-npm,target=/root/.npm \
    npm ci
COPY . .
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:8090
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN apk add --no-cache wget \
    && addgroup -S nextgroup \
    && adduser -S nextuser -G nextgroup
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
RUN chown -R nextuser:nextgroup /app
USER nextuser
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=10s --retries=10 --start-period=30s CMD wget -qO- http://127.0.0.1:3000 || exit 1
CMD ["node", "server.js"]
