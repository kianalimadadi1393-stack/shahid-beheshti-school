FROM node:22-slim

RUN id -u 1000 >/dev/null 2>&1 || useradd -m -u 1000 appuser

ENV PORT=7860 \
    NODE_ENV=production

WORKDIR /app

COPY package*.json ./
RUN npm install --include=dev

COPY . .
RUN npm run build && mkdir -p data uploads && chown -R 1000:1000 /app

USER 1000

EXPOSE 7860

CMD ["npx", "tsx", "server.ts"]
