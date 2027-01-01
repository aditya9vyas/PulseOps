import test from "node:test";
import assert from "node:assert/strict";
import { target, record } from "./monitor.js";
process.env.DB = ":memory:";
const { db } = await import("./db.js");
test("reject unsafe monitor input", () => {
  for (const url of [
    "http://example.org",
    "https://localhost",
    "https://127.1",
    "https://a:b@example.org",
    "https://example.org:8443",
  ])
    assert.throws(() => target(url));
  assert.equal(target("https://example.org").hostname, "example.org");
});
test("failures deduplicate until recovery", () => {
  db.exec("INSERT INTO monitors(name) VALUES('test')");
  for (const code of [500, 0, 503, 200, 502]) record(db, 1, { code, ms: 30 });
  const events = db.prepare("SELECT * FROM incidents ORDER BY id").all();
  assert.equal(events.length, 2);
  assert.ok(events[0].end);
  assert.equal(events[1].end, null);
});
