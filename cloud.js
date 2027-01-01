const hash = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export function valid(raw) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !/^([\w-]+\.)+[a-z]{2,}$/i.test(u.hostname)
  )
    throw Error();
  return u.href;
}
export async function poll(env) {
  const db = env.DB;
  const { results } = await db.prepare("SELECT * FROM monitors LIMIT 10").all();
  await Promise.all(
    results.map(async (m) => {
      const time = Date.now();
      let code = 0,
        ms = null;
      try {
        const res = await fetch(valid(m.url), {
          redirect: "manual",
          signal: AbortSignal.timeout(8000),
          headers: { "User-Agent": "PulseOps/1.0" },
        });
        code = res.status;
        ms = Date.now() - time;
        await res.body?.cancel();
      } catch {}
      const ok = Number(code >= 200 && code < 400);
      const history = JSON.parse(m.history).filter(
        (c) => c.time > time - 86400000,
      );
      history.push({ time, ms, ok, code });
      await db.batch([
        db
          .prepare("UPDATE monitors SET history=? WHERE id=?")
          .bind(JSON.stringify(history.slice(-288)), m.id),
        ok
          ? db
              .prepare("UPDATE incidents SET end=? WHERE mid=? AND end IS NULL")
              .bind(time, m.id)
          : db
              .prepare(
                "INSERT OR IGNORE INTO incidents(mid,start,code) SELECT id,?,? FROM monitors WHERE id=?",
              )
              .bind(time, code, m.id),
      ]);
    }),
  );
}
export default {
  async scheduled(event, env) {
    await poll(env);
  },
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (!["/api", "/status"].includes(path)) return env.ASSETS.fetch(req);
    const db = env.DB,
      pub = path === "/status",
      key = req.headers.get("Authorization");
    const owner = !pub && !!key && key === env.OWNER_KEY;
    const user = pub
      ? null
      : owner
        ? "Owner"
        : key
          ? (
              await db
                .prepare("SELECT name FROM users WHERE key=?")
                .bind(await hash(key))
                .first()
            )?.name
          : null;
    if (!pub && !user) return json({ error: "Invalid access key" }, 401);
    if (req.method === "GET") {
      const { results } = await db
        .prepare("SELECT * FROM monitors" + (pub ? " WHERE public=1" : ""))
        .all();
      const monitors = results.map((m) => ({
        id: m.id,
        name: m.name,
        url: pub ? "" : m.url,
        public: m.public,
        checks: JSON.parse(m.history).filter(
          (c) => c.time > Date.now() - 86400000,
        ),
      }));
      const incidents = (
        await db
          .prepare(
            "SELECT i.* FROM incidents i JOIN monitors m ON i.mid=m.id " +
              (pub ? "WHERE m.public=1 " : "") +
              "ORDER BY start DESC LIMIT 100",
          )
          .all()
      ).results;
      const team = owner
        ? [
            { name: "Owner" },
            ...(await db.prepare("SELECT name FROM users").all()).results,
          ]
        : [];
      return json({ monitors, incidents, user, team });
    }
    if (!owner || req.method !== "POST")
      return json({ error: "Owner access required" }, 403);
    try {
      const a = await req.json(),
        name = String(a.name || "").trim();
      if (["add", "invite"].includes(a.action) && (!name || name.length > 45))
        throw Error();
      switch (a.action) {
        case "check":
          await poll(env);
          break;
        case "add": {
          const result = await db
            .prepare(
              "INSERT INTO monitors(name,url,public) SELECT ?,?,? WHERE (SELECT count(*) FROM monitors)<10",
            )
            .bind(name, valid(a.url), Number(!!a.public))
            .run();
          if (!result.meta.changes)
            return json({ error: "Maximum 10 monitors" }, 400);
          break;
        }
        case "remove":
          await db.batch([
            db.prepare("DELETE FROM monitors WHERE id=?").bind(a.id),
            db.prepare("DELETE FROM incidents WHERE mid=?").bind(a.id),
          ]);
          break;
        case "invite": {
          if (name === "Owner") throw Error();
          const key = crypto.randomUUID() + crypto.randomUUID();
          await db
            .prepare("INSERT INTO users VALUES(?,?)")
            .bind(name, await hash(key))
            .run();
          return json({ key });
        }
        case "revoke":
          await db.prepare("DELETE FROM users WHERE name=?").bind(name).run();
          break;
        default:
          throw Error();
      }
      return json({});
    } catch {
      return json(
        { error: "Use a unique HTTPS URL or a unique viewer name." },
        400,
      );
    }
  },
};
