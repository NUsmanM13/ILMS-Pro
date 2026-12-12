# ILMS — production konteyner (Node.js 22 LTS, root bo'lmagan foydalanuvchi)
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=3000 HOST=0.0.0.0 \
    DATA_DIR=/app/data UPLOAD_DIR=/app/uploads \
    RESTART_ON_RESTORE=1

WORKDIR /app
COPY package.json ./
# Faqat production paketlari; better-sqlite3 qurilmasa ham ichki node:sqlite ishlatiladi
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY . .
RUN mkdir -p /app/data /app/uploads && chown -R node:node /app/data /app/uploads

USER node
EXPOSE 3000
VOLUME ["/app/data", "/app/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
