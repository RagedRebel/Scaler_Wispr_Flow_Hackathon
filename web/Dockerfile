FROM node:22-alpine
WORKDIR /srv/web
COPY package*.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
CMD ["npm","run","dev","--","-H","0.0.0.0"]
