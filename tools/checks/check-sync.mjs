// Проверки клиентской синхронизации (dist/merrick/sync.js) с mock fetch/API.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import profile from "../../src/profiles/merrick/profile.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const syncSrc = fs.readFileSync(path.join(root, "dist", "merrick", "sync.js"), "utf8");

const cases = [];
function check(name, cond, extra) {
  cases.push((cond ? "OK   " : "FAIL ") + name + (extra ? " | " + extra : ""));
}

function payload(marker) {
  return {
    app: "merrick",
    version: 2,
    wallet: { version: 2, wallets: [], items: [{ item: "Метка " + marker, weight: 1, qty: 1 }], magic: [], treasures: [], journal: [] },
    xp: 0, xpLog: [], activeLevel: "3",
    sheets: { "3": { hp: { current: 18, max: 18, temp: 0 }, marker } },
    abilityScores: { str: 10, dex: 16, con: 14, int: 12, wis: 14, cha: 10 }
  };
}

function makeServer(token) {
  const server = {
    revision: 0, payload: null, updatedAt: "", token,
    calls: [],
    fetch: async (url, opts = {}) => {
      server.calls.push({ url, method: opts.method || "GET", headers: opts.headers || {}, body: opts.body });
      const method = opts.method || "GET";
      const json = (status, obj) => ({
        status, ok: status >= 200 && status < 300,
        json: async () => obj
      });
      if (method === "GET") {
        if (!server.payload) return json(404, { error: "not_found" });
        return json(200, { profile: "merrick", revision: server.revision, updatedAt: server.updatedAt, payload: server.payload });
      }
      if (method === "PUT") {
        const auth = (opts.headers && opts.headers.Authorization) || "";
        if (!auth) return json(401, { error: "unauthorized" });
        if (auth !== "Bearer " + server.token) return json(403, { error: "forbidden" });
        const body = JSON.parse(opts.body);
        if (body.baseRevision !== server.revision) {
          return json(409, {
            error: "conflict",
            current: server.payload ? {
              profile: "merrick", revision: server.revision, updatedAt: server.updatedAt, payload: server.payload
            } : null
          });
        }
        server.revision++;
        server.payload = body.payload;
        server.updatedAt = "2026-12-29T17:00:0" + server.revision + "Z";
        return json(server.revision === 1 ? 201 : 200, {
          profile: "merrick", revision: server.revision, updatedAt: server.updatedAt
        });
      }
      return json(405, { error: "method_not_allowed" });
    }
  };
  return server;
}

function makeApp(server, store = {}) {
  const listeners = {};
  let clickHandler = null;
  let tokenInput = { value: "" };
  const panel = { innerHTML: "" };
  const toasts = [];
  let exported = 0;
  const state = {
    payload: payload("local1"),
    applied: null,
    walletApplied: null
  };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  const document = {
    getElementById: (id) => (id === "syncPanel" ? panel : id === "syncToken" ? tokenInput : null),
    addEventListener: (type, fn) => { if (type === "click") clickHandler = fn; },
    querySelectorAll: () => []
  };
  const window = {
    APP_PROFILE: profile,
    localStorage,
    document,
    navigator: { onLine: true },
    crypto: { randomUUID: () => "test-device" },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    dispatchEvent: (ev) => {
      (listeners[ev.type] || []).forEach((fn) => fn(ev));
      return true;
    },
    toast: (msg) => { toasts.push(String(msg)); },
    SheetApp: {
      getExportPayload: () => JSON.parse(JSON.stringify(state.payload)),
      setStore: (p) => { state.applied = JSON.parse(JSON.stringify(p)); state.payload = JSON.parse(JSON.stringify(p)); },
      exportAll: () => { exported++; }
    },
    WalletApp: {
      setState: (w) => { state.walletApplied = JSON.parse(JSON.stringify(w)); }
    },
    CustomEvent: function (type) { this.type = type; }
  };
  window.window = window;
  const ctx = {
    window, document, localStorage, navigator: window.navigator,
    console, Date, Math, JSON, Number, String, Object, Array, Promise, Boolean,
    setTimeout, clearTimeout, fetch: server.fetch, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(syncSrc, ctx);
  return {
    window, ctx, panel, store, state, toasts,
    get exported() { return exported; },
    setToken(value) { tokenInput = { value }; },
    click(dataset) {
      const b = { dataset };
      clickHandler({ target: { closest: () => b } });
    },
    async online(value) {
      window.navigator.onLine = value;
      ctx.navigator.onLine = value;
      window.dispatchEvent({ type: value ? "online" : "offline" });
    },
    fireSheetChange() {
      window.dispatchEvent({ type: "merrick:sheet-changed" });
    }
  };
}

async function main() {
  const server = makeServer("tok-merrick");
  const store = {};
  const app = makeApp(server, store);

  check("sync.js инициализирует панель", typeof app.window.SheetSync === "object" &&
    /Только в браузере/.test(app.panel.innerHTML) && /syncToken/.test(app.panel.innerHTML));

  app.setToken("wrong-token");
  app.click({ sync: "saveToken" });
  check("сохранение неверного токена в localStorage",
    JSON.parse(store["merrick-sync-v1"] || "{}").token === "wrong-token");
  app.state.payload = payload("local1");
  const badPush = await app.window.SheetSync.syncNow({ silent: true });
  check("запись с чужим токеном отклоняется", badPush === false && server.revision === 0);

  app.setToken("tok-merrick");
  app.click({ sync: "saveToken" });
  check("сохранение верного токена", JSON.parse(store["merrick-sync-v1"]).token === "tok-merrick");
  const okPush = await app.window.SheetSync.syncNow({ silent: true });
  check("первая выгрузка создаёт revision 1",
    okPush === true && server.revision === 1 && server.payload.sheets["3"].marker === "local1" &&
    app.window.SheetSync.getMeta().revision === 1 && app.window.SheetSync.getMeta().dirty === false);
  check("в экспорт не попадает токен", !JSON.stringify(app.window.SheetApp.getExportPayload()).includes("tok-merrick"));

  app.state.payload = payload("local2");
  app.fireSheetChange();
  check("изменение листа помечает локальную копию как dirty",
    app.window.SheetSync.getMeta().dirty === true);
  app.window.SheetSync.cancelTimer();
  const okPush2 = await app.window.SheetSync.syncNow({ silent: true });
  check("повторная выгрузка увеличивает ревизию",
    okPush2 === true && server.revision === 2 && server.payload.sheets["3"].marker === "local2");

  const server3 = makeServer("tok-merrick");
  server3.revision = 2;
  server3.updatedAt = "2026-12-29T17:00:02Z";
  server3.payload = payload("from-server");
  const app2 = makeApp(server3, {});
  const pulled = await app2.window.SheetSync.pullFromServer({ silent: true });
  check("публичное чтение без токена загружает данные сервера",
    pulled === true && app2.state.applied && app2.state.applied.sheets["3"].marker === "from-server" &&
    app2.state.walletApplied && app2.state.walletApplied.items[0].item === "Метка from-server" &&
    app2.window.SheetSync.getMeta().revision === 2 && app2.window.SheetSync.getMeta().dirty === false);

  app2.setToken("tok-merrick");
  app2.click({ sync: "saveToken" });
  app2.state.payload = payload("conflict-local");
  app2.fireSheetChange();
  app2.window.SheetSync.cancelTimer();
  server3.revision = 3;
  server3.updatedAt = "2026-12-29T17:00:03Z";
  server3.payload = payload("server-changed");
  const conflicted = await app2.window.SheetSync.syncNow({ silent: true });
  check("устаревшая ревизия даёт конфликт",
    conflicted === false && app2.window.SheetSync.getMeta().dirty === true &&
    /Конфликт ревизий/.test(app2.panel.innerHTML));
  app2.click({ sync: "takeServer" });
  check("выбор «Оставить сервер» применяет серверный снимок",
    app2.state.applied.sheets["3"].marker === "server-changed" &&
    app2.window.SheetSync.getMeta().revision === 3 &&
    app2.window.SheetSync.getMeta().dirty === false &&
    !/Конфликт ревизий/.test(app2.panel.innerHTML));

  await app2.online(false);
  app2.state.payload = payload("offline-edit");
  app2.fireSheetChange();
  app2.window.SheetSync.cancelTimer();
  const offlinePush = await app2.window.SheetSync.syncNow({ silent: true });
  check("офлайн сохраняет изменения локально",
    offlinePush === false && app2.window.SheetSync.getMeta().dirty === true &&
    /Офлайн/.test(app2.panel.innerHTML));
  await app2.online(true);
  app2.window.SheetSync.cancelTimer();
  const onlinePush = await app2.window.SheetSync.syncNow({ silent: true });
  check("после возврата сети изменения выгружаются",
    onlinePush === true && server3.revision === 4 &&
    server3.payload.sheets["3"].marker === "offline-edit" &&
    app2.window.SheetSync.getMeta().dirty === false);

  console.log(cases.join("\n"));
  const failed = cases.filter((c) => c.startsWith("FAIL"));
  console.log(failed.length ? "\nПровалено: " + failed.length : "\nВсе проверки синхронизации пройдены: " + cases.length);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
