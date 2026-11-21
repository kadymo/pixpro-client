# Development stage
FROM node:20-alpine AS development

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci

COPY . .

EXPOSE 4200

CMD ["npm", "run", "start", "--", "--host", "0.0.0.0", "--poll", "2000"]

# Build stage
FROM node:20-alpine AS build

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build --configuration=production

# Production stage
FROM nginx:alpine AS production

ENV API_GATEWAY_URL=http://api-gateway:3000 \
    NGINX_ENVSUBST_FILTER=^API_GATEWAY_URL$

COPY --from=build /usr/src/app/dist/pixpro-client/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
