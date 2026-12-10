FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm install --workspaces --include-workspace-root
COPY packages/shared packages/shared
COPY server server
RUN npm run -w server build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
RUN npm install --omit=dev -w packages/shared -w server
COPY packages/shared packages/shared
COPY --from=build /app/server/dist ./server/dist
COPY server/migrations server/migrations
COPY server/scripts server/scripts
USER node
EXPOSE 4000
CMD ["sh", "-c", "node server/dist/db/migrate.js && node server/dist/db/seed.js && exec node server/dist/index.js"]