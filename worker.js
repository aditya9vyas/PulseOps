import { db } from "./db.js";
import { record, probe } from "./monitor.js";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "redis";
let redis;
if (process.env.REDIS_URL) {
  redis = createClient({ url: process.env.REDIS_URL });
  redis.on("error", () => console.error("Redis unavailable"));
  await redis.connect();
}
async function check({ id, url }) {
  let result;
  try {
    result = await probe(url);
  } catch {
    result = { code: 0, ms: null };
  }
  record(db, id, result);
}
while (true) {
  const batch = db
    .prepare(
      "UPDATE monitors SET due=? WHERE id IN (SELECT id FROM monitors WHERE due<=? ORDER BY due LIMIT 5) RETURNING id,url",
    )
    .all(Date.now() + 60000, Date.now());
  await Promise.all(
    batch.map(async (m) => {
      if (
        redis &&
        !(await redis.set("probe:" + m.id, "1", { NX: true, EX: 50 }))
      )
        return;
      await check(m);
    }),
  );
  await sleep(1000);
}
