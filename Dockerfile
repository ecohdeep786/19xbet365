# syntax=docker/dockerfile:1.7
# 19xbet365 production image: builds the React SPA and serves it from the
# Express API with a non-root runtime user.

FROM node:22-alpine AS web-build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN --mount=type=cache,target=/root/.npm npm ci --prefix frontend
COPY shared ./shared
COPY frontend ./frontend
RUN npm run build --prefix frontend

FROM node:22-alpine AS api-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000
WORKDIR /app

COPY --from=api-deps /app/backend/node_modules ./backend/node_modules
COPY backend/package.json ./backend/package.json
COPY backend/src ./backend/src
COPY backend/db ./backend/db
COPY shared ./shared
COPY --from=web-build /app/frontend/dist ./frontend/dist

RUN addgroup -S nodeapp \
 && adduser -S -G nodeapp nodeapp \
 && chown -R nodeapp:nodeapp /app
USER nodeapp
WORKDIR /app/backend

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const p=process.env.PORT||4000;fetch('http://127.0.0.1:'+p+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
