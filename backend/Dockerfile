# FairSeat backend image: used by the "seed", "api" and "worker" services.
# Build context is the repository root (npm workspaces share one lockfile).
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install only the backend workspace's production dependencies.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace backend --include-workspace-root=false \
 && npm cache clean --force

COPY backend/src backend/src
COPY scripts scripts

USER node
EXPOSE 3000
CMD ["node", "backend/src/server.js"]
