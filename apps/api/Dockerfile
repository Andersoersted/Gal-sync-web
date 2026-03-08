FROM oven/bun:1.3.10 AS base
WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/db/package.json packages/db/package.json

RUN bun install --frozen-lockfile

COPY . .

WORKDIR /app/apps/api
CMD ["bun", "run", "start"]
