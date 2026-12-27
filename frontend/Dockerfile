# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder

ARG VITE_API_BASE_URL=http://localhost:8080
ARG VITE_THUMBNAIL_BASE_URL=http://192.168.1.100/thumbnails
ARG VITE_VIDEO_PROTOCOL=vlc
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_THUMBNAIL_BASE_URL=${VITE_THUMBNAIL_BASE_URL}
ENV VITE_VIDEO_PROTOCOL=${VITE_VIDEO_PROTOCOL}

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 5173

CMD ["nginx", "-g", "daemon off;"]
