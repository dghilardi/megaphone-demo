# Deps stage - download dependencies
FROM node:24 AS deps
WORKDIR /app
COPY react-vite-demo/package*.json /app/
RUN npm ci

# Build stage - Produce the React production bundle
FROM node:24 AS build
WORKDIR /app
COPY --from=deps /app /app
COPY react-vite-demo/. /app

RUN npm run build

# Dist stage - assemble built app with nginx server (PROD)
FROM nginx:1.25 AS dist
COPY --from=build /app/dist/ /bin/www
COPY docker/nginx/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD [ "nginx", "-g", "daemon off;" ]