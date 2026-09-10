import { sql } from "drizzle-orm";
import { integer, text } from "drizzle-orm/sqlite-core";

export const createId = (): string => crypto.randomUUID();

export const idColumn = <TName extends string>(name: TName) =>
  text(name).primaryKey().$defaultFn(createId);

export const timestampColumns = () => ({
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsecond') * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsecond') * 1000)`)
    .$onUpdate(() => new Date()),
});
