import { defineConfig } from 'drizzle-kit';

/**
 * After changing src/schema.ts run `npm run db:generate -w @app/db` to create a new SQL migration
 * in ./migrations. Migrations are applied automatically when the server opens the database.
 *
 * Moving to PostgreSQL or MySQL later: change `dialect` here, the table helpers in schema.ts
 * (sqliteTable -> pgTable / mysqlTable) and the driver in client.ts. Queries stay the same.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './migrations',
});
