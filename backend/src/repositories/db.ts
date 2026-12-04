import { env } from '../config/env.js';

export const sql = (text: string, ...values: unknown[]) => env.db.prepare(text).bind(...values);
export const rows = async <T>(text: string, ...values: unknown[]) => (await sql(text, ...values).all<T>()).results;
export const first = <T>(text: string, ...values: unknown[]) => sql(text, ...values).first<T>();
/** Rows changed by one write. */
export const run = async (text: string, ...values: unknown[]) => (await sql(text, ...values).run()).meta.changes;
/** All statements commit together or not at all. */
export const batch = (statements: D1PreparedStatement[]) => env.db.batch(statements);
export const isUniqueError = (e: unknown) => e instanceof Error && /UNIQUE constraint/i.test(e.message);
export const nowIso = () => new Date().toISOString();
