/* Синхронизация листа и кошелька с API на VPS.
   Чтение публичное, запись — по Bearer-токену профиля.
   localStorage остаётся офлайн-копией; серверная ревизия — источник истины при наличии сети. */
(function () {
  "use strict";

  const P = window.APP_PROFILE;
  if (!P) return;
  const META_KEY = P.id + "-sync-v1";
  const DEBOUNCE_MS = 1800;

  function readMeta() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(META_KEY) || "null"); } catch (e) {}
    const meta = raw && typeof raw === "object" ? raw : {};
    if (!meta.deviceId) meta.deviceId = makeDeviceId();
    return {
      token: typeof meta.token === "string" ? meta.token : "",
      revision: Number(meta.revision) > 0 ? Math.floor(Number(meta.revision)) : 0,
      lastSyncAt: typeof meta.lastSyncAt === "string" ? meta.lastSyncAt : "",
      dirty: !!meta.dirty,
      deviceId: String(meta.deviceId)
    };
  }

  function makeDeviceId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    } catch (e) {}
    return "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function saveMeta() {
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {}
  }

  function apiUrl() {
    const base = (window.WALLET_SYNC_BASE || "/api/wallet/v1").replace(/\/+$/, "");
    return base + "/characters/" + encodeURIComponent(P.id);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }

  function toastSafe(msg) {
    if (typeof window.toast === "function") window.toast(msg);
  }

  function statusInfo() {
    if (state.conflict) return { cls: "cooling", text: "Конфликт ревизий" };
    if (!state.online) return { cls: "cooling", text: "Офлайн" };
    if (meta.dirty) return { cls: "cooling", text: "Есть локальные изменения" };
    if (meta.revision > 0) return { cls: "ready", text: "Синхронизировано · rev " + meta.revision };
    return { cls: "", text: "Только в браузере" };
  }

  function renderPanel() {
    const el = document.getElementById("syncPanel");
    if (!el) return;
    const st = statusInfo();
    const last = meta.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString("ru-RU") : "";
    let h = '<div class="card">' +
      '<div class="reshead"><b>Синхронизация с сервером</b><span class="tag ' + st.cls + '">' +
        esc(st.text) + "</span></div>" +
      '<div class="hint">Чтение данных с сервера публичное, запись — по токену профиля «' +
        esc(P.id) + '». Данные в браузере остаются офлайн-копией.</div>' +
      '<div class="field" style="margin-top:8px"><label>Токен записи</label>' +
        '<input id="syncToken" type="password" autocomplete="off" value="' + esc(meta.token) +
        '" placeholder="Bearer-токен для ' + esc(P.id) + '"></div>' +
      '<div class="btnrow">' +
        '<button class="btn small primary" data-sync="push"' + (state.busy ? " disabled" : "") +
          ">Синхронизировать</button>" +
        '<button class="btn small" data-sync="pull"' + (state.busy ? " disabled" : "") +
          ">Загрузить с сервера</button>" +
        '<button class="btn small" data-sync="saveToken">Сохранить токен</button>' +
      "</div>" +
      (last ? '<div class="hint">Последняя синхронизация: ' + esc(last) +
        " · ревизия " + meta.revision + "</div>" : "") +
      (meta.dirty && !state.conflict && meta.token && state.online
        ? '<div class="hint" style="color:var(--gold)">Есть локальные изменения — синхронизация отправит их на сервер.</div>'
        : "");
    if (state.conflict) {
      const srv = state.conflict;
      h += '<div class="card warn" style="margin-top:10px">' +
        '<b>Конфликт ревизий</b>' +
        '<div class="hint" style="color:inherit">На сервере ревизия ' + esc(srv.revision) +
          (srv.updatedAt ? " от " + esc(new Date(srv.updatedAt).toLocaleString("ru-RU")) : "") +
          ", а локальная копия изменена. Выберите, что сохранить.</div>" +
        '<div class="btnrow">' +
          '<button class="btn small primary" data-sync="takeServer">Оставить сервер</button>' +
          '<button class="btn small danger" data-sync="forcePush">Загрузить локальное поверх</button>' +
          '<button class="btn small" data-sync="exportLocal">Скачать локальный экспорт</button>' +
        "</div></div>";
    }
    h += "</div>";
    el.innerHTML = h;
  }

  let meta = readMeta();
  const state = {
    busy: false,
    applying: false,
    initialized: false,
    online: typeof navigator === "undefined" || navigator.onLine !== false,
    conflict: null
  };
  let syncTimer = null;

  function markDirty() {
    if (state.applying || !state.initialized) return;
    meta.dirty = true;
    saveMeta();
    renderPanel();
    scheduleSync();
  }

  function scheduleSync() {
    if (syncTimer) clearTimeout(syncTimer);
    if (!meta.token) return;
    syncTimer = setTimeout(function () {
      syncTimer = null;
      if (meta.dirty && state.online) syncNow({ silent: true });
    }, DEBOUNCE_MS);
  }

  function applyServerPayload(data) {
    if (!data || !data.payload) return false;
    state.applying = true;
    try {
      if (data.payload.wallet && window.WalletApp && typeof window.WalletApp.setState === "function") {
        window.WalletApp.setState(data.payload.wallet);
      }
      if (window.SheetApp && typeof window.SheetApp.setStore === "function") {
        window.SheetApp.setStore(data.payload);
      }
    } finally {
      state.applying = false;
    }
    meta.revision = Number(data.revision) || 0;
    meta.lastSyncAt = data.updatedAt || new Date().toISOString();
    meta.dirty = false;
    state.conflict = null;
    saveMeta();
    renderPanel();
    return true;
  }

  async function syncNow(opts) {
    opts = opts || {};
    if (state.busy) return false;
    if (!state.online) {
      meta.dirty = true;
      saveMeta();
      renderPanel();
      if (!opts.silent) toastSafe("Нет сети — изменения сохранены локально");
      return false;
    }
    if (!meta.token) {
      if (!opts.silent) toastSafe("Введите токен записи для профиля");
      return false;
    }
    state.busy = true;
    renderPanel();
    try {
      const payload = window.SheetApp && typeof window.SheetApp.getExportPayload === "function"
        ? window.SheetApp.getExportPayload()
        : null;
      if (!payload) {
        if (!opts.silent) toastSafe("Данные листа ещё не готовы");
        return false;
      }
      let res, data;
      try {
        res = await fetch(apiUrl(), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + meta.token
          },
          body: JSON.stringify({
            baseRevision: meta.revision || 0,
            payload: payload,
            deviceId: meta.deviceId
          }),
          cache: "no-store"
        });
        data = await res.json().catch(function () { return {}; });
      } catch (e) {
        state.online = false;
        meta.dirty = true;
        saveMeta();
        renderPanel();
        if (!opts.silent) toastSafe("Сервер недоступен — изменения сохранены локально");
        return false;
      }
      if (res.status === 409) {
        state.conflict = data.current || { revision: 0, updatedAt: "", payload: null };
        meta.dirty = true;
        saveMeta();
        renderPanel();
        toastSafe("Конфликт: на сервере другая ревизия");
        return false;
      }
      if (res.status === 401 || res.status === 403) {
        if (!opts.silent) toastSafe("Токен не подходит для профиля «" + P.id + "»");
        return false;
      }
      if (!res.ok) {
        if (!opts.silent) toastSafe("Ошибка сервера: " + (data.error || res.status));
        return false;
      }
      meta.revision = Number(data.revision) || meta.revision;
      meta.lastSyncAt = data.updatedAt || new Date().toISOString();
      meta.dirty = false;
      state.conflict = null;
      saveMeta();
      if (!opts.silent) toastSafe("Синхронизировано · rev " + meta.revision);
      return true;
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  async function pullFromServer(opts) {
    opts = opts || {};
    if (state.busy) return false;
    if (!state.online) {
      if (!opts.silent) toastSafe("Нет сети");
      return false;
    }
    state.busy = true;
    renderPanel();
    try {
      let res, data;
      try {
        res = await fetch(apiUrl(), { method: "GET", cache: "no-store" });
        data = await res.json().catch(function () { return {}; });
      } catch (e) {
        state.online = false;
        renderPanel();
        if (!opts.silent) toastSafe("Сервер недоступен");
        return false;
      }
      if (res.status === 404) {
        if (!opts.silent) toastSafe("На сервере ещё нет данных для этого профиля");
        return false;
      }
      if (!res.ok || !data.payload) {
        if (!opts.silent) toastSafe("Ошибка сервера: " + (data.error || res.status));
        return false;
      }
      if (meta.dirty && !opts.force) {
        state.conflict = data;
        saveMeta();
        renderPanel();
        toastSafe("На сервере есть данные, а локально — изменения. Выберите вариант.");
        return false;
      }
      const ok = applyServerPayload(data);
      if (ok && !opts.silent) toastSafe("Данные загружены с сервера · rev " + data.revision);
      return ok;
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  function saveTokenFromInput() {
    const input = document.getElementById("syncToken");
    const value = input ? String(input.value || "").trim() : "";
    meta.token = value;
    saveMeta();
    renderPanel();
    toastSafe(value ? "Токен сохранён" : "Токен очищен");
    if (value && meta.dirty) scheduleSync();
  }

  function takeServer() {
    if (!state.conflict || !state.conflict.payload) return;
    const ok = applyServerPayload(state.conflict);
    if (ok) toastSafe("Оставлены данные сервера · rev " + meta.revision);
  }

  async function forcePush() {
    if (!state.conflict) return;
    const srvRev = Number(state.conflict.revision) || 0;
    state.conflict = null;
    meta.revision = srvRev;
    meta.dirty = true;
    saveMeta();
    renderPanel();
    await syncNow({});
  }

  document.addEventListener("click", function (e) {
    const b = e.target.closest && e.target.closest("[data-sync]");
    if (!b) return;
    const act = b.dataset.sync;
    if (act === "push") syncNow({});
    else if (act === "pull") pullFromServer({});
    else if (act === "saveToken") saveTokenFromInput();
    else if (act === "takeServer") takeServer();
    else if (act === "forcePush") forcePush();
    else if (act === "exportLocal" && window.SheetApp && typeof window.SheetApp.exportAll === "function") {
      window.SheetApp.exportAll();
    }
  });

  window.addEventListener(P.walletEvent, markDirty);
  window.addEventListener(P.id + ":sheet-changed", markDirty);
  window.addEventListener("online", function () {
    state.online = true;
    renderPanel();
    if (meta.token && meta.dirty) scheduleSync();
  });
  window.addEventListener("offline", function () {
    state.online = false;
    renderPanel();
  });

  state.initialized = true;
  renderPanel();
  if (meta.token && meta.dirty && state.online) scheduleSync();

  window.SheetSync = {
    getMeta: function () { return Object.assign({}, meta); },
    setMeta: function (next) {
      meta = Object.assign(readMeta(), next || {});
      saveMeta();
      renderPanel();
      return Object.assign({}, meta);
    },
    syncNow: syncNow,
    pullFromServer: pullFromServer,
    render: renderPanel,
    cancelTimer: function () { if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; } }
  };
})();
