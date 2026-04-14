FROM node:20-alpine AS build
WORKDIR /app

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ .
RUN npm run build -- --configuration production

FROM nginx:alpine AS runtime

COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/docker-entrypoint.d/ /docker-entrypoint.d/
RUN chmod +x /docker-entrypoint.d/*.sh
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html

EXPOSE 80
