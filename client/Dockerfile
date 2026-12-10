FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm install --workspaces --include-workspace-root
COPY packages/shared packages/shared
COPY client client
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run -w client build

FROM nginx:alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 80