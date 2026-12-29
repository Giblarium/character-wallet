// Механика профиля merrick: загрузка без крови/заклинаний, отдых,
// псионика, ввод характеристик и производные, сохранение/экспорт/ссылка.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import profile from "../../src/profiles/merrick/profile.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "../../dist/merrick");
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
  const toasts = [];
  const walletState = {
    items: [{ item: "Кожаный доспех", note: "10 зм", weight: 10, qty: 1, owner: "Меррик" }],
    magic: [], treasures: []
  };
  let weightRefresh = 0;
  let rnd = 0.99;
  const vmath = Object.create(Math);
  vmath.random = () => rnd;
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
    console, Date, Math: vmath, JSON, Number, String, Object, Array, RegExp, parseInt, isFinite
  };
  ctx.window.localStorage = ctx.localStorage;
  ctx.window.document = ctx.document;
  ctx.window.addEventListener = () => {};
  ctx.window.toast = (msg) => { toasts.push(String(msg)); };
  ctx.window.location = { hash: "" };
  ctx.location = ctx.window.location;
  ctx.window.APP_PROFILE = profile;
  ctx.window.WalletApp = {
    getState: () => walletState,
    setState: () => {},
    reset: () => {},
    refreshWeight: () => { weightRefresh++; }
  };
  vm.createContext(ctx);
  vm.runInContext(dataSrc, ctx);
  vm.runInContext(sheetSrc, ctx);
  return {
    ctx, els, API: ctx.window.SheetApp, toasts,
    get weightRefresh() { return weightRefresh; },
    setRandom(v) { rnd = v; },
    click(dataset) {
      const b = { dataset: dataset || {} };
      handlers.click({ target: { closest: () => b } });
    },
    change(dataset, value) {
      const target = { dataset: dataset || {}, value: String(value) };
      handlers.change({ target });
      return target;
    }
  };
}

/* 1. Загрузка и отрисовка без крови и без заклинаний. */
{
  const app = makeApp({});
  const state = app.API.getState();
  const store = app.API.getStore();
  check("Меррик загружается без ошибок", !!app.API && !!state && !!store);
  check("нет ресурса blood", !Object.prototype.hasOwnProperty.call(state.res, "blood"));
  check("есть ресурсы psi и whisperFree", state.res.psi === 0 && state.res.whisperFree === 0);
  check("характеристики-черновик 10 сохранены в store",
    ["str", "dex", "con", "int", "wis", "cha"].every((k) => store.abilityScores[k] === 10));
  check("стартовые ХП: 18/18", state.hp.max === 18 && state.hp.current === 18);
  check("в шапке нет чипа «Кровь»", !/Кровь/.test(app.els.hStats.innerHTML), app.els.hStats.innerHTML);
  check("в шапке есть XP", /XP/.test(app.els.hStats.innerHTML), app.els.hStats.innerHTML);
  check("в быстрых карточках нет крови и чужих источников магии",
    !/Кровь|Волшебник|Вентру/.test(app.els.sheetQuick.innerHTML), app.els.sheetQuick.innerHTML);
  check("в быстрых карточках есть общие показатели",
    /КД/.test(app.els.sheetQuick.innerHTML) && /Инициатива/.test(app.els.sheetQuick.innerHTML) &&
    /Пасс\. Восприятие/.test(app.els.sheetQuick.innerHTML));
  check("на вкладке «Магия» заглушка без заклинаний", /Заклинаний нет/.test(app.els.magicTop.innerHTML));
  check("вкладка «Псионика» отрисована",
    /Кости пси-энергии/.test(app.els.psionicsMain.innerHTML) &&
    /Усиленная псионикой сноровка/.test(app.els.psionicsMain.innerHTML) &&
    /Психический шёпот/.test(app.els.psionicsMain.innerHTML) &&
    /Психические клинки/.test(app.els.psionicsMain.innerHTML) &&
    /Точное прицеливание/.test(app.els.psionicsMain.innerHTML));
  check("на вкладке «Псионика» есть кнопки бросков",
    /data-act="psionicsRoll"/.test(app.els.psionicsMain.innerHTML) &&
    /data-act="psionicsAction"/.test(app.els.psionicsMain.innerHTML));
  check("карточки характеристик содержат поля ввода",
    (app.els.sheetAbilities.innerHTML.match(/data-ability-score=/g) || []).length === 6);
  check("есть подсказка «черновик до броска»", /черновик до броска/.test(app.els.sheetAbilities.innerHTML));
  check("личность Меррика отрисована", /Мастеровой-оружейник|Закон и ремесло/.test(app.els.sheetPersonality.innerHTML));
  check("навыки и умения отрисованы", /Скрытность/.test(app.els.sheetSkills.innerHTML) &&
    /Клинок душ · 3 уровень/.test(app.els.sheetFeatures.innerHTML));
}

/* 2. Короткий и долгий отдых без крови. */
{
  const app = makeApp({});
  const setPsi = (used) => {
    const s = app.API.getState();
    s.res.psi = used;
    app.API.setState(s);
  };
  setPsi(3);
  app.click({ act: "restShort" });
  check("короткий отдых: 3 потраченные → 2", app.API.getState().res.psi === 2, String(app.API.getState().res.psi));
  app.click({ act: "restShort" });
  check("короткий отдых: 2 → 1", app.API.getState().res.psi === 1, String(app.API.getState().res.psi));
  app.click({ act: "restShort" });
  check("короткий отдых: 1 → 0", app.API.getState().res.psi === 0, String(app.API.getState().res.psi));
  app.click({ act: "restShort" });
  check("короткий отдых: ниже 0 не уходит", app.API.getState().res.psi === 0, String(app.API.getState().res.psi));
  check("короткий отдых пишется в журнал", /Короткий отдых/.test(app.API.getState().log[0].text));

  const beforeLong = app.API.getState();
  beforeLong.res.psi = 4;
  beforeLong.res.whisperFree = 1;
  beforeLong.hp.current = 3;
  beforeLong.hp.temp = 2;
  beforeLong.hitDice.used = 2;
  beforeLong.death = { succ: 1, fail: 2 };
  app.API.setState(beforeLong);
  app.click({ act: "restLong" });
  const after = app.API.getState();
  check("длинный отдых без крови срабатывает", /Длинный отдых/.test(after.log[0].text), after.log[0].text);
  check("длинный отдых восстанавливает все 4 Кости", after.res.psi === 0, String(after.res.psi));
  check("длинный отдых сбрасывает бесплатный шёпот", after.res.whisperFree === 0, String(after.res.whisperFree));
  check("длинный отдых восстанавливает ХП и кости хитов",
    after.hp.current === after.hp.max && after.hp.temp === 0 && after.hitDice.used === 0);
  check("длинный отдых сбрасывает спасброски от смерти", after.death.succ === 0 && after.death.fail === 0);
  check("в тосте длинного отдыха нет крови", !/кров/i.test(app.toasts[app.toasts.length - 1] || ""));
}

/* 3. Психический шёпот, броски и отметки. */
{
  const store = {};
  const app = makeApp(store);
  app.setRandom(0.99); // к6 = 6, к4 = 4, к20 = 20
  app.click({ act: "psionicsAction", id: "whisper", action: "use" });
  let s = app.API.getState();
  check("шёпот: первый раз без траты кости",
    s.res.whisperFree === 1 && s.res.psi === 0 && /без траты Кости/.test(s.log[0].text) && /6 часов/.test(s.log[0].text),
    s.log[0].text);
  app.click({ act: "psionicsAction", id: "whisper", action: "use" });
  s = app.API.getState();
  check("шёпот: второй раз тратит Кость пси-энергии",
    s.res.psi === 1 && /потрачена Кость/.test(s.log[0].text), s.log[0].text);
  app.click({ act: "psionicsRoll", formula: "4d6", label: "Пул Костей" });
  check("пул 4к6 бросается", /4к6 \[6, 6, 6, 6\] = 24/.test(app.API.getState().log[0].text), app.API.getState().log[0].text);
  app.click({ act: "psionicsAction", id: "knack", action: "roll" });
  check("сноровка: бросок 1к6 пишется в журнал",
    /Усиленная псионикой сноровка/.test(app.API.getState().log[0].text) && app.API.getState().res.psi === 1);
  app.click({ act: "psionicsAction", id: "aim", action: "toggle" });
  check("точное прицеливание отмечается", app.API.getState().psionics.preciseAim === true &&
    /активно/.test(app.els.psionicsMain.innerHTML));
  app.change({ sfield: "psionicsNotes" }, "цель — кузнец");
  check("заметка псионики сохраняется", app.API.getState().psionics.notes === "цель — кузнец");
  const reloaded = makeApp(store);
  check("состояние псионики сохраняется после перезагрузки",
    reloaded.API.getState().psionics.preciseAim === true &&
    reloaded.API.getState().psionics.notes === "цель — кузнец" &&
    reloaded.API.getState().res.psi === 1);
}

/* 4. Ввод характеристик, производные, сохранение, экспорт/ссылка. */
{
  const store = {};
  const app = makeApp(store);
  const setAbility = (key, value) => app.change({ abilityScore: key }, value);
  check("поле ввода: значение 10 по умолчанию", app.API.getAbilityScore("dex") === 10);

  setAbility("str", 8);
  setAbility("dex", 16);
  setAbility("con", 14);
  setAbility("int", 12);
  setAbility("wis", 14);
  setAbility("cha", 10);
  const scores = app.API.getStore().abilityScores;
  check("введённые характеристики сохранены в store",
    scores.str === 8 && scores.dex === 16 && scores.con === 14 &&
    scores.int === 12 && scores.wis === 14 && scores.cha === 10, JSON.stringify(scores));
  check("модификаторы считаются от введённых значений",
    app.API.getAbilityScore("dex") === 16 && app.API.getAbilityScore("str") === 8);
  check("максимум ХП пересчитан: 8 + 2 + 2 × (5 + 2) = 24",
    app.API.getState().hp.max === 24 && app.API.getState().hp.current === 18,
    `${app.API.getState().hp.current}/${app.API.getState().hp.max}`);

  const h = app.els.hStats.innerHTML;
  check("КД пересчитан: 11 + Лов = 14", /<b>14<\/b> КД/.test(h), h);
  check("инициатива пересчитана: +3", /<b>\+3<\/b> Иниц\./.test(h), h);
  check("пассивное Восприятие пересчитано: 10 + 2 + 2 = 14", /<b>14<\/b> Пасс\./.test(h), h);
  check("ХП в шапке обновлены", /<b>18\/24<\/b> ХП/.test(h), h);

  const saveText = (key) => {
    const m = new RegExp('data-key="' + key + '"[^>]*>([^<]+)<').exec(app.els.sheetAbilities.innerHTML);
    return m ? m[1].trim() : "";
  };
  check("спасбросок Ловкости: +3 + 2 = +5", saveText("dex") === "Спас +5", saveText("dex"));
  check("спасбросок Интеллекта: +1 + 2 = +3", saveText("int") === "Спас +3", saveText("int"));
  check("спасбросок Силы: −1", saveText("str") === "Спас −1", saveText("str"));

  const skillBonus = (name) => {
    const m = new RegExp('<span class="sname">' + name + '[\\s\\S]*?<span class="sbonus">([^<]+)</span>').exec(app.els.sheetSkills.innerHTML);
    return m ? m[1].trim() : "";
  };
  check("Скрытность: 3 + 2×2 = +7", skillBonus("Скрытность") === "+7", skillBonus("Скрытность"));
  check("Ловкость рук: 3 + 2×2 = +7", skillBonus("Ловкость рук") === "+7", skillBonus("Ловкость рук"));
  check("Расследование: 1 + 2 = +3", skillBonus("Расследование") === "+3", skillBonus("Расследование"));
  check("Убеждение: 0 + 2 = +2", skillBonus("Убеждение") === "+2", skillBonus("Убеждение"));
  check("Восприятие: 2 + 2 = +4", skillBonus("Восприятие") === "+4", skillBonus("Восприятие"));
  check("Проницательность: 2 + 2 = +4", skillBonus("Проницательность") === "+4", skillBonus("Проницательность"));

  const attacks = app.els.combatAttacks.innerHTML;
  check("Психический клинок: атака +5 (Лов +3, БМ +2)",
    /data-hit="5" data-name="Психический клинок"[^>]*>Атака \+5/.test(attacks), attacks);
  check("Психический клинок: урон 1к6+3",
    /data-dmg="1d6\+3" data-type="психический" data-name="Психический клинок"[^>]*>Урон 1к6\+3/.test(attacks), attacks);
  check("Кинжал: урон 1к4+3", /1d4\+3/.test(attacks) && /1к4\+3/.test(attacks));
  check("Короткий лук: урон 1к6+3", /data-dmg="1d6\+3" data-type="колющий" data-name="Короткий лук"/.test(attacks));
  check("обновление характеристик обновляет вес кошелька", app.weightRefresh > 0);

  setAbility("con", 6);
  let st = app.API.getState();
  check("понижение Телосложения уменьшает максимум ХП: 8 − 2 + 2 × (5 − 2) = 12",
    st.hp.max === 12, String(st.hp.max));
  check("текущие ХП ограничены новым максимумом", st.hp.current === 12, String(st.hp.current));
  setAbility("con", 14);
  st = app.API.getState();
  check("повышение Телосложения не лечит текущие ХП сверх прежнего значения",
    st.hp.max === 24 && st.hp.current === 12, `${st.hp.current}/${st.hp.max}`);

  setAbility("dex", 25);
  check("ввод 25 ограничивается 20", app.API.getAbilityScore("dex") === 20 && app.API.getStore().abilityScores.dex === 20);
  check("Лов 20: КД 16, атака +7, урон 1к6+5",
    /<b>16<\/b> КД/.test(app.els.hStats.innerHTML) &&
    /data-hit="7" data-name="Психический клинок"/.test(app.els.combatAttacks.innerHTML) &&
    /data-dmg="1d6\+5"[^>]*data-name="Психический клинок"/.test(app.els.combatAttacks.innerHTML));
  setAbility("dex", 0);
  check("ввод 0 ограничивается 1",
    app.API.getAbilityScore("dex") === 1 && app.API.getStore().abilityScores.dex === 1);
  check("Лов 1: КД 6, атака −3, урон 1к6−5",
    /<b>6<\/b> КД/.test(app.els.hStats.innerHTML) &&
    /data-hit="-3" data-name="Психический клинок"/.test(app.els.combatAttacks.innerHTML) &&
    /data-dmg="1d6-5"[^>]*data-name="Психический клинок"/.test(app.els.combatAttacks.innerHTML));
  setAbility("dex", 16);
  check("возврат Лов 16", app.API.getAbilityScore("dex") === 16);

  const savedRaw = JSON.parse(store[profile.sheetKey] || "{}");
  check("abilityScores лежат в localStorage",
    savedRaw.abilityScores && savedRaw.abilityScores.dex === 16 && savedRaw.abilityScores.con === 14);

  const reload = makeApp(store);
  check("после перезагрузки характеристики и производные сохранены",
    reload.API.getAbilityScore("dex") === 16 && reload.API.getAbilityScore("con") === 14 &&
    reload.API.getState().hp.max === 24 && reload.API.getState().hp.current === 12 &&
    /<b>14<\/b> КД/.test(reload.els.hStats.innerHTML) &&
    /data-hit="5" data-name="Психический клинок"/.test(reload.els.combatAttacks.innerHTML));

  const exp = app.API.getExportPayload();
  check("экспорт содержит abilityScores", exp.app === "merrick" && exp.version === 2 &&
    exp.abilityScores && exp.abilityScores.dex === 16 && exp.abilityScores.con === 14,
    JSON.stringify(exp.abilityScores));
  const shr = app.API.getSharePayload();
  check("ссылка содержит abilityScores", shr.app === "merrick" && shr.v === 2 &&
    shr.abilityScores && shr.abilityScores.dex === 16 && shr.abilityScores.con === 14,
    JSON.stringify(shr.abilityScores));

  const imported = makeApp({});
  imported.API.setStore(exp);
  check("импорт экспорта восстанавливает характеристики и производные",
    imported.API.getAbilityScore("dex") === 16 && imported.API.getAbilityScore("con") === 14 &&
    imported.API.getState().hp.max === 24 &&
    /data-hit="5" data-name="Психический клинок"/.test(imported.els.combatAttacks.innerHTML));
  const shared = makeApp({});
  shared.API.setStore(shr);
  check("импорт ссылки восстанавливает характеристики и производные",
    shared.API.getAbilityScore("dex") === 16 && shared.API.getAbilityScore("con") === 14 &&
    shared.API.getState().hp.max === 24 &&
    /<b>14<\/b> КД/.test(shared.els.hStats.innerHTML));

  const oldRaw = JSON.parse(store[profile.sheetKey]);
  delete oldRaw.abilityScores;
  const oldStore = Object.assign({}, store, { [profile.sheetKey]: JSON.stringify(oldRaw) });
  const oldApp = makeApp(oldStore);
  check("старое сохранение без abilityScores получает черновик 10",
    ["str", "dex", "con", "int", "wis", "cha"].every((k) => oldApp.API.getStore().abilityScores[k] === 10) &&
    oldApp.API.getAbilityScore("dex") === 10);

  app.API.reset();
  check("сброс листа не сбрасывает введённые характеристики",
    app.API.getAbilityScore("dex") === 16 && app.API.getAbilityScore("con") === 14 &&
    app.API.getState().hp.max === 24 && app.API.getState().hp.current === 24);
  app.click({ act: "restLong" });
  check("длинный отдых не сбрасывает характеристики",
    app.API.getAbilityScore("dex") === 16 && app.API.getAbilityScore("con") === 14);
}

/* 5. Вдохновение: несколько штук, счётчик, миграция булева значения. */
{
  const store = {};
  const app = makeApp(store);
  check("вдохновение по умолчанию 0", app.API.getState().inspiration === 0);
  app.click({ act: "insp", d: "1" });
  app.click({ act: "insp", d: "1" });
  check("можно накопить несколько вдохновений",
    app.API.getState().inspiration === 2 && /class="inspval">2</.test(app.els.combatMain.innerHTML),
    app.els.combatMain.innerHTML);
  const reload = makeApp(store);
  check("несколько вдохновений сохраняются после перезагрузки",
    reload.API.getState().inspiration === 2);
  app.click({ act: "insp", d: "-1" });
  check("вдохновение уменьшается на 1", app.API.getState().inspiration === 1);
  app.click({ act: "insp", d: "-1" });
  app.click({ act: "insp", d: "-1" });
  check("вдохновение не уходит ниже 0", app.API.getState().inspiration === 0);

  const raw = JSON.parse(store[profile.sheetKey]);
  const rawTrue = JSON.parse(JSON.stringify(raw));
  rawTrue.sheets["3"].inspiration = true;
  const appTrue = makeApp({ [profile.sheetKey]: JSON.stringify(rawTrue) });
  check("старое inspiration=true превращается в 1", appTrue.API.getState().inspiration === 1);
  const rawFalse = JSON.parse(JSON.stringify(raw));
  rawFalse.sheets["3"].inspiration = false;
  const appFalse = makeApp({ [profile.sheetKey]: JSON.stringify(rawFalse) });
  check("старое inspiration=false превращается в 0", appFalse.API.getState().inspiration === 0);
}

console.log(cases.join("\n"));
const failed = cases.filter((c) => c.startsWith("FAIL"));
console.log(failed.length ? "\nПровалено: " + failed.length : "\nВсе проверки Меррика пройдены: " + cases.length);
process.exit(failed.length ? 1 : 0);
