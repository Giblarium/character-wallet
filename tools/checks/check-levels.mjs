// Разовая проверка панели смены уровня из «Опыта». Запуск: node campaigns/guild-life/app/tools/check-levels.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, "../../dist/elanor");
const profile = (await import("../../src/profiles/elanor/profile.mjs")).default;
const store = {};
const els = {};
const ctx = {
  window: {},
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  },
  document: {
    getElementById: (id) => els[id] || null,
    addEventListener: () => {},
    querySelectorAll: () => []
  },
  console,
  Date, Math, JSON, Number, String, Object, Array
};
ctx.window.localStorage = ctx.localStorage;
ctx.window.document = ctx.document;
ctx.window.addEventListener = () => {};
ctx.window.toast = () => {};
ctx.window.location = { hash: "" };
ctx.location = ctx.window.location;
ctx.window.APP_PROFILE = profile;

vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(app, "sheet-data.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(app, "sheet.js"), "utf8"), ctx);

const API = ctx.window.SheetApp;
const xpEl = { id: "sheetXp", innerHTML: "" };
els.sheetXp = xpEl;

const state = () => {
  const raw = JSON.parse(store["elanor-sheet-v1"] || "{}");
  raw.sheets = raw.sheets || {};
  return raw;
};
const active = () => state().activeLevel;
const panel = () => xpEl.innerHTML
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ")
  .trim();

function set(xpValue, level) {
  const st = state();
  st.xp = xpValue;
  st.activeLevel = String(level);
  st.sheets[String(level)] = st.sheets[String(level)] || {};
  st.sheets[String(level)].hp = st.sheets[String(level)].hp || { current: 1, max: 1, temp: 0 };
  store["elanor-sheet-v1"] = JSON.stringify(st);
  API.setStore(st);
}

const cases = [];
function check(name, cond, extra) {
  cases.push((cond ? "OK   " : "FAIL ") + name + (extra ? " | " + extra : ""));
}

// 1. Рабочее состояние: 2 197 XP на листе 4 — панели смены нет, есть только архив.
set(2197, 4);
check("2 197 XP на листе 4: лист 4", String(active()) === "4", panel().slice(0, 90));
check("2 197 XP: панели смены нет", panel().indexOf("Лист 4 ур.") < 0, panel().slice(0, 90));
check("2 197 XP: архив прошлого листа", panel().indexOf("Лист 3 ур.") >= 0);
check("2 197 XP: назад на 3", API.setLevel("3") === true && String(active()) === "3");

// 2. 2 197 XP на листе 3 — без панели (переходить некуда, архива нет).
set(2197, 3);
check("2 197 XP на листе 3: ни панели, ни архива",
  panel().indexOf("Лист 3 ур.") < 0 && panel().indexOf("На 4 уровень") < 0, panel().slice(0, 90));

// 3. Порог 4 уровня (2 700) на листе 3 — панель с кнопкой «На 4 уровень».
set(2700, 3);
check("2 700 XP на листе 3: панель есть", panel().indexOf("Лист 3 ур.") >= 0);
check("2 700 XP на листе 3: кнопка ведёт на 4", panel().indexOf("На 4 уровень") >= 0);
check("переход на 4", API.setLevel("4") === true && String(active()) === "4");

// 4. На листе 4 при 2 700 — назад через архив.
set(2700, 4);
check("на листе 4 назад через архив", panel().indexOf("Лист 3 ур.") >= 0);
check("назад на 3", API.setLevel("3") === true && String(active()) === "3");

// 5. 6 500 XP: лист 5 заведён, на листе 4 появляется кнопка «На 5 уровень».
set(6500, 4);
check("6 500 XP на листе 4: кнопка «На 5 уровень» есть", panel().indexOf("На 5 уровень") >= 0, panel().slice(0, 140));
check("6 500 XP: переход на 5", API.setLevel("5") === true && String(active()) === "5");
check("на листе 5 при 6 500: следующего листа нет", panel().indexOf("На 6 уровень") < 0, panel().slice(0, 140));
check("на листе 5: архив 4 и 3 уровня",
  panel().indexOf("Лист 4 ур.") >= 0 && panel().indexOf("Лист 3 ур.") >= 0);
check("на листе 5: подсказка до 6 уровня", panel().indexOf("7 500 XP") >= 0, panel().slice(0, 160));

// 5а. На листе 4 при 2 700 кнопки «На 5 уровень» нет — порог 6 500.
set(2700, 4);
check("2 700 XP на листе 4: кнопки «На 5 уровень» нет", panel().indexOf("На 5 уровень") < 0, panel().slice(0, 140));

// 6. Переход вверх без опыта отбит.
set(1000, 3);
check("вверх без опыта отбит (на 4)", API.setLevel("4") === false && String(active()) === "3");
check("вверх без опыта отбит (на 5)", API.setLevel("5") === false && String(active()) === "3");
check("несуществующий лист отбит", API.setLevel("9") === false && String(active()) === "3");

// 7. Опыт не сбрасывает лист сам.
set(2197, 4);
API.addXp(10);
check("начисление опыта не меняет лист", String(active()) === "4", panel().slice(0, 90));
API.addXp(-500);
check("списание опыта не меняет лист", String(active()) === "4");

// 8. Счётчики принадлежат персонажу, а не листу уровня.
const legacy = JSON.parse(store["elanor-sheet-v1"]);
delete legacy.counters;
legacy.sheets["4"].counters = [{ id: "c1", name: "Дни без крови", value: 2, max: 5 }];
API.setStore(legacy);
const migrated = API.getStore();
check("счётчик перенесён из листа к персонажу",
  migrated.counters.length === 1 && migrated.counters[0].name === "Дни без крови",
  JSON.stringify(migrated.counters));
check("в листе счётчиков больше нет", !migrated.sheets["4"].counters);
API.setLevel("3");
check("счётчики видны на другом уровне", API.getStore().counters.length === 1);
API.setLevel("4");
check("возврат на 4 уровень их не теряет", API.getStore().counters.length === 1);

console.log(cases.join("\n"));
const failed = cases.filter((c) => c.startsWith("FAIL"));
console.log(failed.length ? "\nПровалов: " + failed.length : "\nВсе проверки пройдены: " + cases.length);
process.exit(failed.length ? 1 : 0);
