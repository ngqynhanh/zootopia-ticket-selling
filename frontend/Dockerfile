# ---- Build stage: compile the React app ----
FROM node:22-alpine AS build
WORKDIR /app
# Install dependencies first so they are cached between builds.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The app calls the API with relative URLs (/api/v1), proxied by nginx below.
RUN npm run build

# ---- Runtime stage: static files served by nginx ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
