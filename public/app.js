const main = document.querySelector("main"),
  dialog = document.querySelector("dialog");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const icon = (n) => `<i data-lucide="${n}"></i>`;
const percent = (c) =>
  c.length
    ? ((100 * c.filter((x) => x.ok).length) / c.length).toFixed(2) + "%"
    : "—";
const avg = (c) => {
  let a = c.filter((x) => x.ms != null);
  return a.length
    ? Math.round(a.reduce((s, x) => s + x.ms, 0) / a.length) + " ms"
    : "—";
};
const time = (t) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const age = (t) => {
  let n = Math.floor((Date.now() - t) / 60000);
  return n < 1
    ? "Just now"
    : n < 60
      ? n + "m ago"
      : Math.floor(n / 60) + "h ago";
};
let data,
  key = sessionStorage.keyValue || "",
  tab = "Overview",
  watch = false,
  previous = new Set();
function latency(checks) {
  const recent = checks.slice(-48);
  if (!recent.length) return "";
  const peak = Math.max(1, ...recent.map((c) => c.ms || 0));
  return `<p>Response time · peak ${peak} ms</p><svg class="plot" viewBox="0 0 336 72" role="img" aria-label="Recent response times">${recent
    .map((c, j) => {
      const h = Math.max(3, Math.round((70 * (c.ms || 0)) / peak));
      return `<rect x="${(48 - recent.length + j) * 7}" y="${72 - h}" width="5" height="${h}" rx="2" fill="${c.ok ? "#4ce1b4" : "#fb7385"}"><title>${time(c.time)} · ${c.ms ?? "—"} ms</title></rect>`;
    })
    .join("")}</svg>`;
}
const stale = (c) => Date.now() - c.time > 12 * 60000;
dialog.addEventListener("close", () => {
  if (!dialog.open) dialog.replaceChildren();
});
function draw() {
  let { monitors: m, incidents: i, user, team } = data;
  const admin = user === "Owner",
    all = m.flatMap((x) => x.checks),
    active = i.filter((x) => !x.end),
    up = m.filter((x) => x.checks.at(-1)?.ok && !stale(x.checks.at(-1))).length;
  const tabs = ["Overview", "Incidents", ...(admin ? ["Team"] : [])];
  if (!tabs.includes(tab)) tab = "Overview";
  const status = !m.length
    ? "No monitors yet"
    : active.length
      ? "Service disruption"
      : up < m.length
        ? "Awaiting checks"
        : "All systems operational";
  main.innerHTML = `<header><div class="wrap"><strong><b>${icon("activity")}</b>PulseOps</strong><nav>${tabs.map((t) => `<button data-tab="${t}" class="${tab === t ? "selected" : ""}">${t}</button>`).join("")}</nav><aside><button title="Browser alerts while open" data-act="alerts">${icon(watch ? "bell-ring" : "bell")}</button><button data-act="login">${icon(user ? "log-out" : "lock-keyhole")}${user ? "Sign out" : "Sign in"}</button></aside></div></header>
 <section class="wrap"><div class="row title"><div><small>${user ? esc(user) + " / WORKSPACE" : "PUBLIC STATUS"}</small><h1>${tab === "Overview" ? "Service overview" : tab}</h1></div>
 ${admin ? `<button class="primary" data-act="${tab === "Team" ? "invite" : "add"}">${icon("plus")}${tab === "Team" ? "Add viewer" : "Add monitor"}</button>` : `<button data-act="share">${icon("link")} Share</button>`}</div>
 ${
   tab === "Overview"
     ? `<div class="banner ${active.length ? "bad" : ""}">${icon(active.length ? "triangle-alert" : "circle-check")} ${status}<span>Updated ${time(Date.now())}</span></div>
 <div class="grid">${[
   ["radio", "Services up", up + " / " + m.length],
   ["activity", "Uptime", percent(all)],
   ["timer", "Avg. response", avg(all)],
   ["siren", "Open incidents", active.length],
 ]
   .map(([n, l, v]) => `<article>${icon(n)}${l}<h2>${v}</h2></article>`)
   .join("")}</div>
 <div class="row"><h3>Monitors</h3><span>Last 24 hours · ${all.length} checks</span></div>
 <article class="list">${
   m
     .map((x) => {
       const c = x.checks,
         last = c.at(-1),
         state = !last
           ? "Pending"
           : stale(last)
             ? "Stale"
             : last.ok
               ? "Up"
               : "Down";
       return `<button class="service" data-id="${x.id}"><div><strong>${esc(x.name)}</strong><span>${last ? "Checked " + age(last.time) : "Waiting for first check"}</span></div><em class="${state}">${state}</em><div class="bars">${Array.from(
         { length: 48 },
         (_, j) => {
           const a = c.slice(-48)[j - Math.max(0, 48 - c.length)];
           return `<i class="${a ? (a.ok ? "ok" : "fail") : ""}" title="${a ? time(a.time) + " · " + (a.ms ?? "—") + " ms" : "No sample"}"></i>`;
         },
       ).join(
         "",
       )}</div><div>${percent(c)}<span>Uptime</span></div><div>${avg(c)}<span>Response</span></div>${icon("chevron-right")}</button>`;
     })
     .join("") || "<p>No services to display.</p>"
 }</article><p>Each bar represents one check, newest on the right. Gray bars have no data.</p>`
     : tab === "Incidents"
       ? `<article>${i.map((x) => `<div class="row"><div>${esc(m.find((y) => y.id === x.mid)?.name)}<p>${new Date(x.start).toLocaleString()} · ${x.code ? "HTTP " + x.code : "Connection failed"}</p></div>${x.end ? "Recovered " + time(x.end) : "Ongoing"}</div>`).join("") || "No incidents recorded."}</article>`
       : `<article>${team.map((x, j) => `<div class="row">${esc(x.name)}${x.name === "Owner" ? "Administrator" : `<button data-revoke="${j}">Revoke viewer</button>`}</div>`).join("")}</article>`
 }
 <footer>PulseOps &nbsp; / &nbsp; HTTPS monitoring <a href="https://github.com/aditya9vyas/PulseOps">GitHub ↗</a><a href="https://echoqueue-desk.aditya9vyassuas.workers.dev/issue/pulseops" target="_blank" rel="noopener noreferrer">Report an issue</a></footer></section>`;
  lucide.createIcons();
}
function modal(title, body, submit = "") {
  dialog.innerHTML = `<form><div class="row"><h3>${esc(title)}</h3><button type="button">×</button></div>${body}<p id="error"></p>${submit ? `<button class="primary">${submit}</button>` : ""}</form>`;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.showModal();
}
async function api(body) {
  const r = await fetch(body || key ? "/api" : "/status", {
    headers: { Authorization: key },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (r.status === 401) {
    key = "";
    delete sessionStorage.keyValue;
  }
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Request failed");
  return d;
}
async function refresh() {
  const d = await api();
  if (watch)
    for (const x of d.incidents)
      if (!x.end && !previous.has(x.id))
        new Notification("PulseOps outage", {
          body: d.monitors.find((m) => m.id === x.mid)?.name,
        });
  previous = new Set(d.incidents.map((x) => x.id));
  data = d;
  draw();
}
main.onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  let { act, tab: t, id, revoke } = b.dataset;
  if (t) {
    tab = t;
    draw();
    return;
  }
  if (act === "login" && key) {
    key = "";
    delete sessionStorage.keyValue;
    return refresh();
  }
  if (act === "share") {
    await navigator.clipboard.writeText(location.origin + "/");
    b.textContent = "Copied";
    return;
  }
  if (act === "alerts") {
    watch =
      !watch &&
      "Notification" in window &&
      (await Notification.requestPermission()) === "granted";
    draw();
    modal(
      "Browser alerts",
      watch
        ? "New outages will trigger notifications while this tab stays open."
        : "Alerts are off. Allow notifications in your browser to enable them.",
    );
    return;
  }
  let payload = {};
  if (id) {
    const m = data.monitors.find((x) => x.id == id);
    payload.id = m.id;
    act = "remove";
    modal(
      m.name,
      `<p>${esc(m.url || "Recent HTTPS checks")}</p>${latency(m.checks)}${
        m.checks
          .slice(-10)
          .reverse()
          .map(
            (x) =>
              `<div class="row">${time(x.time)} <span>${x.code ? "HTTP " + x.code : "Connection failed"}</span> ${x.ms ?? "—"} ms</div>`,
          )
          .join("") || "Waiting for first result"
      }`,
      data.user === "Owner" ? "Delete monitor" : "",
    );
  } else if (revoke != null) {
    act = "revoke";
    payload.name = data.team[revoke].name;
    modal("Revoke access?", esc(payload.name), "Revoke");
  } else if (act === "login")
    modal(
      "Workspace sign in",
      '<label>Access key<input type="password" required name="key"></label>',
      "Sign in",
    );
  else
    modal(
      act === "invite" ? "Add read-only viewer" : "Add HTTPS monitor",
      '<label>Name<input required maxlength="45" name="name"></label>' +
        (act === "add"
          ? '<label>URL<input required type="url" name="url" placeholder="https://example.com"></label><label><input type="checkbox" name="public"> Show on public status page</label>'
          : ""),
      "Save",
    );
  dialog.querySelector("form").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const fields = Object.fromEntries(new FormData(ev.target));
      let r;
      if (act === "login") {
        key = fields.key.trim();
        if (!key) throw Error("Enter a key");
        await refresh();
        sessionStorage.keyValue = key;
      } else {
        if (
          act === "remove" &&
          !confirm("Permanently delete this monitor and its history?")
        )
          return;
        r = await api({ ...payload, ...fields, action: act });
        await refresh();
      }
      dialog.close();
      if (r?.key)
        modal(
          "Copy this viewer key now",
          `<input readonly value="${esc(r.key)}">`,
        );
    } catch (err) {
      dialog.querySelector("#error").textContent = err.message;
    }
  };
};
function offline() {
  main.innerHTML = "<p>Unable to refresh live status. Retrying shortly.</p>";
}
refresh().catch(() => refresh().catch(offline));
setInterval(() => refresh().catch(offline), 60000);
