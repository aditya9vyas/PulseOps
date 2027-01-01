import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import worker, { poll } from "./cloud.js";

test("Cloud API isolates private monitors, revokes keys and records outages", async (t) => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  function prepare(sql, args = []) {
    const s = db.prepare(sql);
    return {
      bind: (...a) => prepare(sql, a),
      first: () => s.get(...args),
      all: () => ({ results: s.all(...args) }),
      run: () => ({ meta: s.run(...args) }),
    };
  }
  const env = {
    OWNER_KEY: "owner",
    DB: { prepare, batch: (ops) => ops.map((x) => x.run()) },
  };
  const request = (key, body) =>
    worker.fetch(
      new Request("https://test.org/" + (key ? "api" : "status"), {
        method: body ? "POST" : "GET",
        headers: { Authorization: key },
        body: JSON.stringify(body),
      }),
      env,
    );
  assert.equal((await request("bad")).status, 401);
  for (const pub of [true, false]) {
    const r = await request("owner", {
      action: "add",
      name: "test",
      url: "https://example.org/" + pub,
      public: pub,
    });
    assert.equal(r.status, 200);
  }
  const { key } = await (
    await request("owner", { action: "invite", name: "Sam" })
  ).json();
  assert.equal((await (await request(key)).json()).monitors.length, 2);
  assert.equal((await request(key, { action: "remove", id: 1 })).status, 403);
  await request("owner", { action: "revoke", name: "Sam" });
  assert.equal((await request(key)).status, 401);
  let status = 503;
  t.mock.method(globalThis, "fetch", async () => new Response("", { status }));
  await poll(env);
  await poll(env);
  status = 200;
  await poll(env);
  const d = await (await request("")).json();
  assert.equal(d.monitors.length, 1);
  assert.equal(d.monitors[0].url, "");
  assert.equal(d.monitors[0].checks.length, 3);
  assert.equal(d.incidents.length, 1);
  assert.ok(d.incidents[0].end);
});
