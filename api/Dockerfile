FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY prisma.config.ts tsconfig.json tsconfig.seed.json ./
COPY prisma ./prisma
COPY src ./src
# prebuild chạy "prisma generate" (client sinh vào src/generated, tsc biên dịch sang dist/generated).
# build biên dịch thêm seed sang dist/seed (chạy bằng node, không cần tsx): npm run db:seed:prod
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
# prisma CLI (devDependency) cần cho "migrate deploy" khi container khởi động
# Ghim đúng phiên bản prisma trong package-lock.json (không dùng dải ^, tránh lệch với lockfile và @prisma/client)
RUN npm install --omit=dev && npm install --no-save "prisma@$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version")"
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY --from=build /app/dist ./dist
USER node
EXPOSE 5000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
