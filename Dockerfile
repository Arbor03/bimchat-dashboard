FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY index.html dev-fragments.js vite.config.js ./
RUN VITE_TEAM_ACCESS=1 VITE_FRAGMENT_PROXY=1 npm run build
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY package.json server.mjs dev-fragments.js ./
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node","server.mjs"]