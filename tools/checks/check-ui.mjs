// Проверки UI-поведения: порядок верхних карточек, отсутствие опыта у Аргентоса,
// спасброски от смерти при 0 ХП и порядок заклинаний Аргентоса.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import argentosProfile from "../../src/profiles/argentos/profile.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const appDir = path.join(root, "dist", "argentos");
const dataSrc = fs.readFileSync(path.join(appDir, "sheet-data.js"), "utf8");
const sheetSrc = fs.readFileSync(path.join(appDir, "sheet.js"), "utf8");

const cases = [];
function check(name, cond, extra) {
  cases.push((cond ? "OK   " : "FAIL ") + name + (extra ? " | " + extra : ""));
}

function fakeEl(id) {
  return {
    id, innerHTML: "", textContent: "", value: "", style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }
  };
}

function makeApp(store) {
  const els = {};
  const handlers = {};
  const ctx = {
    window: {},
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    document: {
      getElementById: (id) => els[id] || (els[id] = fakeEl(id)),
      addEventListener: (type, fn) => { handlers[type] = fn; },
      querySelectorAll: () => []
    },
    console, Date, Math, JSON, Number, String, Object, Array, RegExp, parseInt, isFinite
  };
  ctx.window.localStorage = ctx.localStorage;
  ctx.window.document = ctx.document;
  ctx.window.addEventListener = () => {};
  ctx.window.toast = () => {};
  ctx.window.location = { hash: "" };
  ctx.location = ctx.window.location;
  ctx.window.APP_PROFILE = argentosProfile;
  vm.createContext(ctx);
  vm.runInContext(dataSrc, ctx);
  vm.runInContext(sheetSrc, ctx);
  return {
    ctx, els, API: ctx.window.SheetApp,
    click(dataset) {
      const b = { dataset: dataset || {} };
      handlers.click({ target: { closest: () => b } });
    }
  };
}

/* 1. Верхние карточки — три колонки во всех собранных профилях. */
for (const p of ["argentos", "elanor", "merrick"]) {
  const css = fs.readFileSync(path.join(root, "dist", p, "sheet.css"), "utf8");
  check(`${p}: .quickgrid в три колонки`,
    /\.quickgrid\{[^}]*grid-template-columns:repeat\(3,1fr\)/.test(css));
  check(`${p}: нет двухколоночного .quickgrid на узком экране`,
    !/\.quickgrid\{grid-template-columns:repeat\(2,1fr\)/.test(css));
}

/* 2. Аргентос: опыт не используется, смерть только при 0 ХП, порядок заклинаний. */
{
  const store = {};
  const app = makeApp(store);
  check("Аргентос загружается", !!app.API);
  check("Аргентос: флаг xp выключен", argentosProfile.features.xp === false);
  check("Аргентос: блок опыта пуст", app.els.sheetXp.innerHTML === "", app.els.sheetXp.innerHTML);
  check("Аргентос: в шапке нет XP", !/XP/.test(app.els.hStats.innerHTML), app.els.hStats.innerHTML);
  check("Аргентос: заголовок памятки без даров", argentosProfile.ui.magicExtraHeading === "Памятка");

  const combat = () => app.els.combatMain.innerHTML;
  check("спасброски от смерти скрыты при ХП > 0", !/Спасброски от смерти/.test(combat()));

  const s = app.API.getState();
  s.hp.current = 0;
  app.API.setState(s);
  const deathHtml = combat();
  check("спасброски от смерти видны при 0 ХП", /Спасброски от смерти/.test(deathHtml));
  check("спасброски от смерти: один ряд", (deathHtml.match(/class="deathrow"/g) || []).length === 1,
    String((deathHtml.match(/class="deathrow"/g) || []).length));
  check("спасброски от смерти: две группы", (deathHtml.match(/class="deathside"/g) || []).length === 2);
  check("спасброски от смерти: слева провалы, справа успехи",
    deathHtml.indexOf("Провалы") >= 0 && deathHtml.indexOf("Успехи") >= 0 &&
    deathHtml.indexOf("Провалы") < deathHtml.indexOf("Успехи") &&
    deathHtml.indexOf('data-kind="fail"') < deathHtml.indexOf('data-kind="succ"'));

  app.click({ act: "death", kind: "fail", n: "1" });
  app.click({ act: "death", kind: "succ", n: "1" });
  check("круги смерти отмечают провал и успех",
    app.API.getState().death.fail === 1 && app.API.getState().death.succ === 1);
  s.hp.current = s.hp.max;
  app.API.setState(s);
  check("спасброски от смерти скрываются при лечении", !/Спасброски от смерти/.test(combat()));

  const magic = app.els.magicList.innerHTML;
  const order = ["Чудотворство", "Туманное облако", "Лечение ран", "Поглощение стихий", "Разговор с животными", "Малое восстановление", "Животные чувства"];
  const positions = order.map((name) => magic.indexOf(name));
  check("Аргентос: все заклинания в основном списке", positions.every((p) => p >= 0), positions.join(","));
  check("Аргентос: сначала заговоры, потом уровневые",
    positions.every((p, i) => i === 0 || p > positions[i - 1]) &&
    magic.indexOf("Заговоры · 1") >= 0 && magic.indexOf("Заклинания · 6") >= 0 &&
    magic.indexOf("Заговоры · 1") < magic.indexOf("Заклинания · 6"),
    positions.join(","));
  check("Аргентос: заговор с кнопкой «Сотворить»",
    /data-act="cast" data-i="-1">Сотворить/.test(magic));
  check("Аргентос: Лечение ран с бесплатным кастом в общем порядке",
    /data-act="castFree" data-i="1"/.test(magic) &&
    magic.indexOf("Лечение ран") > magic.indexOf("Туманное облако") &&
    magic.indexOf("Лечение ран") < magic.indexOf("Поглощение стихий"));
  check("Аргентос: дары перенесены в основной список",
    app.els.magicExtra.innerHTML.indexOf("Чудотворство") < 0 &&
    app.els.magicExtra.innerHTML.indexOf("Разговор с животными") < 0 &&
    app.els.magicExtra.innerHTML.indexOf("Животные чувства") < 0 &&
    app.els.magicExtra.innerHTML.indexOf("Изначальной осведомлённости") >= 0);
  check("Аргентос: у даров бейдж «всегда подготовлено»",
    (magic.match(/всегда подготовлено/g) || []).length === 2);
  check("Аргентос: дары без слотовых кнопок, только бесплатное использование",
    /data-act="castFree" data-i="4"/.test(magic) &&
    /data-act="castFree" data-i="5"/.test(magic) &&
    !/data-act="cast" data-i="4" data-slot=/.test(magic) &&
    !/data-act="cast" data-i="5" data-slot=/.test(magic));

  app.click({ act: "cast", i: "-1" });
  check("Аргентос: заговор сотворяется", /Заговор: Чудотворство/.test(app.API.getState().log[0].text),
    app.API.getState().log[0].text);
  app.click({ act: "castFree", i: "1" });
  check("Аргентос: бесплатное Лечение ран расходует ресурс",
    app.API.getState().res.featHeal === 1 && /Бесплатно: Лечение ран/.test(app.API.getState().log[0].text),
    app.API.getState().log[0].text);
  app.click({ act: "castFree", i: "4" });
  check("Аргентос: Разговор с животными применяется бесплатно один раз",
    app.API.getState().res.speakAnimals === 1 &&
    /Бесплатно: Разговор с животными/.test(app.API.getState().log[0].text),
    app.API.getState().log[0].text);
  app.click({ act: "castFree", i: "4" });
  check("Аргентос: повторное применение Разговора с животными запрещено",
    app.API.getState().res.speakAnimals === 1);
  app.click({ act: "castFree", i: "5" });
  check("Аргентос: Животные чувства применяются бесплатно один раз",
    app.API.getState().res.beastSense === 1 &&
    /Бесплатно: Животные чувства/.test(app.API.getState().log[0].text),
    app.API.getState().log[0].text);
  app.click({ act: "restLong" });
  check("Аргентос: длинный отдых восстанавливает дары",
    app.API.getState().res.speakAnimals === 0 && app.API.getState().res.beastSense === 0);
}

console.log(cases.join("\n"));
const failed = cases.filter((c) => c.startsWith("FAIL"));
console.log(failed.length ? "\nПровалено: " + failed.length : "\nВсе UI-проверки пройдены: " + cases.length);
process.exit(failed.length ? 1 : 0);
