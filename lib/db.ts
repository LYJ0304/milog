import postgres from "postgres"
import { drizzle } from "drizzle-orm/postgres-js"
export const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 6 })
export const db = drizzle(client)
