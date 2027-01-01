import { DatabaseSync } from "node:sqlite";
export const db = new DatabaseSync(process.env.DB || "pulse.db");
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,key TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS monitors(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,url TEXT,public INTEGER,due INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS checks(mid INTEGER,time INTEGER,ok INTEGER,ms INTEGER,code INTEGER);
CREATE INDEX IF NOT EXISTS history ON checks(mid,time);
CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,mid INTEGER,start INTEGER,end INTEGER,code INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS ongoing ON incidents(mid) WHERE end IS NULL;`);
