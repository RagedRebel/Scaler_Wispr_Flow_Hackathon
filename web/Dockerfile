FROM node:22-alpine
WORKDIR /srv/web
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* values are inlined at build time.
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh","-c","npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
