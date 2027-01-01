import https from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
export function target(raw) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    ip.isValid(u.hostname)
  )
    throw Error("Use a public HTTPS domain");
  return u;
}
export async function probe(raw) {
  const u = target(raw),
    start = Date.now();
  const { address } = await lookup(u.hostname, { family: 4 });
  if (ip.parse(address).range() !== "unicast" || address.startsWith("169.254."))
    throw Error("Blocked address");
  return new Promise((resolve, reject) => {
    const req = https.get(
      u,
      {
        agent: false,
        family: 4,
        lookup: (_, opts, cb) => cb(null, address, 4),
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        resolve({ code: res.statusCode, ms: Date.now() - start });
        res.destroy();
      },
    );
    req.on("error", reject);
  });
}
export function record(db, id, { code, ms }, now = Date.now()) {
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("SELECT id FROM monitors WHERE id=?").get(id)) {
      const ok = Number(code >= 200 && code < 400);
      db.prepare("INSERT INTO checks VALUES(?,?,?,?,?)").run(
        id,
        now,
        ok,
        ms,
        code,
      );
      if (ok)
        db.prepare(
          "UPDATE incidents SET end=? WHERE mid=? AND end IS NULL",
        ).run(now, id);
      else
        db.prepare(
          "INSERT OR IGNORE INTO incidents(mid,start,code) VALUES(?,?,?)",
        ).run(id, now, code);
      db.prepare("DELETE FROM checks WHERE mid=? AND time<?").run(
        id,
        now - 86400000,
      );
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
