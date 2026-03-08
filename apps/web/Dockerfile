FROM oven/bun:1.3.10 AS base
WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY apps/web/package.json apps/web/package.json

RUN bun install --frozen-lockfile

COPY . .

WORKDIR /app/apps/web
RUN bun run build

CMD ["bun", "run", "start"]
