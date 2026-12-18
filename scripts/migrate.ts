import { migrate } from "drizzle-orm/postgres-js/migrator"
import { db, client } from "../lib/db"
migrate(db, { migrationsFolder: "./drizzle" }).finally(() => client.end())
