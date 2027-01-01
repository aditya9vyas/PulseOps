import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { db } from "./db.js";
import { target } from "./monitor.js";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(24).toString("hex");
function member(name, key = token()) {
  db.prepare("INSERT INTO users VALUES(?,?)").run(name, hash(key));
  return key;
}
if (!db.prepare("SELECT * FROM users WHERE name='Owner'").get()) {
  const key = member("Owner", process.env.OWNER_KEY || token());
  if (!process.env.OWNER_KEY) console.log("Save your owner access key:", key);
}
const worker = new Worker(new URL("./worker.js", import.meta.url));
worker.on("exit", () => process.exit(1));
const html = readFileSync("public/index.html", "utf8");
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  );
  const path = req.url.split("?")[0];
  if (["/", "/app.js", "/icons.js", "/style.css"].includes(path)) {
    res.setHeader(
      "Content-Type",
      path === "/"
        ? "text/html; charset=utf-8"
        : path.endsWith("js")
          ? "text/javascript"
          : "text/css",
    );
    return res.end(path === "/" ? html : readFileSync("public" + path));
  }
  const send = (obj, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  try {
    const pub = path === "/status";
    const user = db
      .prepare("SELECT name FROM users WHERE key=?")
      .get(hash(req.headers.authorization || ""))?.name;
    if (!pub && !user) return send({ error: "Invalid access key" }, 401);
    if (req.method === "GET" && (pub || path === "/api")) {
      const monitors = db
        .prepare("SELECT * FROM monitors" + (pub ? " WHERE public=1" : ""))
        .all()
        .map((m) => {
          const checks = db
            .prepare(
              "SELECT time,ok,ms,code FROM checks WHERE mid=? AND time>? ORDER BY time",
            )
            .all(m.id, Date.now() - 86400000);
          return {
            id: m.id,
            name: m.name,
            url: pub ? "" : m.url,
            public: m.public,
            checks,
          };
        });
      const incidents = db
        .prepare(
          "SELECT i.* FROM incidents i JOIN monitors m ON i.mid=m.id " +
            (pub ? "WHERE m.public=1 " : "") +
            "ORDER BY start DESC LIMIT 100",
        )
        .all();
      return send({
        monitors,
        incidents,
        user: pub ? null : user,
        team:
          !pub && user === "Owner"
            ? db.prepare("SELECT name FROM users").all()
            : [],
      });
    }
    if (pub || path != "/api" || req.method !== "POST" || user !== "Owner")
      return send({ error: "Owner access required" }, 403);
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) throw Error();
    }
    const a = JSON.parse(body),
      name = String(a.name || "").trim();
    if (["add", "invite"].includes(a.action) && (!name || name.length > 45))
      throw Error();
    switch (a.action) {
      case "add":
        db.prepare("INSERT INTO monitors(name,url,public) VALUES(?,?,?)").run(
          name,
          target(a.url).href,
          Number(!!a.public),
        );
        break;
      case "remove":
        db.prepare("DELETE FROM monitors WHERE id=?").run(a.id);
        for (const table of ["checks", "incidents"])
          db.prepare("DELETE FROM " + table + " WHERE mid=?").run(a.id);
        break;
      case "invite":
        return send({ key: member(name) });
      case "revoke":
        db.prepare("DELETE FROM users WHERE name=? AND name!='Owner'").run(
          name,
        );
        break;
      default:
        throw Error();
    }
    send({});
  } catch {
    send(
      {
        error:
          "Check the name and public HTTPS URL. Member names must be unique.",
      },
      400,
    );
  }
}).listen(process.env.PORT || 3000, process.env.HOST || "127.0.0.1", () =>
  console.log("PulseOps listening on port", process.env.PORT || 3000),
);
