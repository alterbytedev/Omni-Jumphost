import "dotenv/config";
import { defineConfig, env } from "@prisma/config";
import { toDirectConnection } from "./src/lib/server/database-url";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // Only for commands such as migrate. The app itself uses DATABASE_URL as it is.
    url: toDirectConnection(process.env.DATABASE_DIRECT_URL || env("DATABASE_URL")),
  },
  migrations: {
    // The condition of Next.js on the server, so that it can use the services of the app.
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
});
