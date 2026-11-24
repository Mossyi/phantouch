FROM node:20-alpine
WORKDIR /app
COPY server.mjs /app/server.mjs
ENV PORT=8788
ENV CONFIG_DIR=/config
ENV STORAGE_ROOTS_DIR=/storage
ENV DATA_DIR=/storage/盘1-主存储
ENV MAX_HISTORY_VERSIONS=10
EXPOSE 8788
VOLUME ["/config", "/storage"]
CMD ["node", "/app/server.mjs"]
