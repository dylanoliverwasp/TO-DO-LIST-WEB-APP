import pg from "pg";
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const q = async (sql, args) => (await db.query(sql, args)).rows;
export const init = () => db.query(`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE, expires TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS lists(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items(id SERIAL PRIMARY KEY, list_id INT NOT NULL REFERENCES lists ON DELETE CASCADE, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT false);`);
