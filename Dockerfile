FROM node:22-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY web/package.json ./web/
RUN npm --prefix web install

COPY server ./server
COPY web ./web
RUN npm --prefix web run build && rm -rf web/node_modules

ENV NODE_ENV=production
ENV PORT=3847
ENV DATA_DIR=/app/data

EXPOSE 3847

VOLUME ["/app/data"]

CMD ["node", "server/index.js"]
