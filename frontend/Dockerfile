# Two stages: build the static site with Node, then serve the files with
# nginx. Node is not needed at runtime, so it is not in the final image.

# ---- build ----
FROM node:24-alpine AS build
WORKDIR /app

# Install dependencies first so this layer is cached until
# package.json or package-lock.json change.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- run ----
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
