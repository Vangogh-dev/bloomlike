import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct connection; hosts with a pooler give a second URL for that.
    // The last fallback lets `prisma generate` run before .env exists.
    url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || "postgresql://vernier:vernier@localhost:5433/vernier",
  },
});
