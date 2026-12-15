FROM node:22-bookworm-slim
WORKDIR /app
COPY server/package*.json ./server/
RUN npm ci --prefix server --omit=dev --no-audit --no-fund \
 && node -e "require('./server/node_modules/sharp')" \
 && npm cache clean --force \
 && mkdir -p /data /backups && chown node:node /data /backups
COPY server/ ./server/
COPY theme/ ./theme/
COPY tools/ ./tools/
COPY design/ ./design/
ENV NODE_ENV=production GRAY_DATA=/data
USER node
RUN node -e "require('./server/community-site.cjs').createSite({filename:':memory:',origin:'http://127.0.0.1:8788',ownerGitHub:'1'},{}).close()"
EXPOSE 8788
CMD ["node", "server/community-site.cjs"]
