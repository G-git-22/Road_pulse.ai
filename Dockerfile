FROM node:24-slim
WORKDIR /app

COPY package.json ./
COPY shared ./shared
COPY backend/package*.json ./backend/
COPY frontend/package*.json ./frontend/

RUN npm --prefix backend ci --omit=dev && npm --prefix frontend ci

COPY backend ./backend
COPY frontend ./frontend

RUN npm --prefix frontend run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["sh", "-c", "cd backend && node --experimental-strip-types src/server.ts"]
