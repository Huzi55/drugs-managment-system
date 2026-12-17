const drizzleConfig = {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite" as const,
  dbCredentials: {
    url: process.env.DATABASE_URL || "./data/pharmacy.db",
  },
};

export default drizzleConfig;
