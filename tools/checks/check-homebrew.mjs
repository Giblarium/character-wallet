// Проверка хоумбру-пакета «Голос крови» (5 уровень): гейт по уровню,
// состав пакета и отсутствие его у листов 3 и 4.
// Запуск из корня репозитория: node campaigns/guild-life/app/tools/check-homebrew.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, "../../dist/elanor");
const profile = (await import("../../src/profiles/elanor/profile.mjs")).default;
const dataSrc = fs.readFileSync(path.join(app, "sheet-data.js"), "utf8");
const sheetSrc = fs.readFileSync(path.join(app, "sheet.js"), "utf8");

const cases = [];
function check(name, cond, extra) {
  cases.push((cond ? "OK   " : "FAIL ") + name + (extra ? " | " + extra : ""));
}

/* 1. Чистые данные: у 3 и 4 уровня нет хоумбру 5 уровня. */
const dataCtx = { window: {} };
vm.createContext(dataCtx);
vm.runInContext(dataSrc, dataCtx);
const root = dataCtx.window.ELANOR;

const hb = (root.homebrew || [])[0];
check("пакет homebrew с порогом 5", !!hb && hb.minLevel === 5, hb ? String(hb.minLevel) : "нет пакета");

for (const key of ["3", "4"]) {
  const lvl = root.levels[key];
  const featNames = lvl.features.map((f) => f.name);
  check(`лист ${key}: нет «Голоса крови»`, featNames.indexOf("Голос крови") < 0);
  check(`лист ${key}: нет ресурса bloodvoice`, !lvl.resources.some((r) => r.id === "bloodvoice"));
  check(`лист ${key}: нет ресурса commandFlesh`, !lvl.resources.some((r) => r.id === "commandFlesh"));
  check(`лист ${key}: нет «Очарования монстра»`, !lvl.spells.list.some((s) => s.name === "Очарование монстра"));
  const charm = lvl.spells.list.find((s) => s.name === "Очарование личности");
  check(`лист ${key}: «Очарование личности» пока без «Крови говорит»`, charm && !charm.free);
  check(`лист ${key}: нет блока bloodVoice`, !lvl.bloodVoice);
}
{
  const lvl = root.levels["5"];
  check("лист 5 заведён в данных (level 5)", !!lvl && lvl.meta.level === 5);
  check("в чистых данных блока 5 ещё нет пакета homebrew",
    !lvl.features.some((f) => f.name === "Голос крови") &&
    !lvl.resources.some((r) => r.id === "bloodvoice") &&
    !lvl.spells.list.some((s) => s.name === "Очарование монстра") &&
    !lvl.bloodVoice);
}

/* 2. Загрузка приложения с реальным листом 5 уровня. */
const store = {};
const els = {};
let clickHandler = null;
const vmath = Object.create(Math);
vmath.random = () => 0.99;
const fakeEl = (id) => ({
  id, innerHTML: "", textContent: "", value: "", style: {},
  addEventListener: () => {},
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }
});
const ctx = {
  window: {},
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  },
  document: {
    getElementById: (id) => els[id] || (els[id] = fakeEl(id)),
    addEventListener: (type, fn) => { if (type === "click") clickHandler = fn; },
    querySelectorAll: () => []
  },
  console,
  Date, Math: vmath, JSON, Number, String, Object, Array
};
ctx.window.localStorage = ctx.localStorage;
ctx.window.document = ctx.document;
ctx.window.addEventListener = () => {};
ctx.window.toast = () => {};
ctx.window.location = { hash: "" };
ctx.location = ctx.window.location;
ctx.window.APP_PROFILE = profile;
vm.createContext(ctx);
vm.runInContext(dataSrc, ctx);

const R = ctx.window.ELANOR;
vm.runInContext(sheetSrc, ctx);

const L4 = R.levels["4"];
const L5 = R.levels["5"];

const feat = L5.features.find((f) => f.name === "Голос крови");
check("лист 5: черта «Голос крови» в «Сородиче»",
  !!feat && feat.source === "class" && feat.level === 5 && feat.tag === "Сородич · 5 уровень");
check("лист 5: краткий текст черты", !!feat && /Подробно — на вкладке «Кровь»/.test(feat.text));
check("лист 5: блок bloodVoice с 4 частями",
  !!L5.bloodVoice && L5.bloodVoice.parts.length === 4 &&
  L5.bloodVoice.parts.map((p) => p.name).join(", ") ===
    "Кровь говорит, Сладость согласия, Приказ плоти, Взгляд хищника");

const bv = L5.resources.find((r) => r.id === "bloodvoice");
const cf = L5.resources.find((r) => r.id === "commandFlesh");
check("лист 5: ресурс «Кровь говорит» (PB, короткий отдых)",
  !!bv && bv.name === "Кровь говорит" && bv.max === "PB" && bv.reset === "short");
check("лист 5: ресурс «Приказ плоти» (PB, долгий отдых)",
  !!cf && cf.name === "Приказ плоти" && cf.max === "PB" && cf.reset === "long");

const cm = L5.spells.list.find((s) => s.name === "Очарование монстра");
check("лист 5: «Очарование монстра» — 4 круг, бесплатно через bloodvoice",
  !!cm && cm.level === 4 && cm.free === "bloodvoice" && cm.source === "ventrue");
const cp = L5.spells.list.find((s) => s.name === "Очарование личности");
check("лист 5: «Очарование личности» получило бесплатное сотворение",
  !!cp && cp.free === "bloodvoice" && cp.freeSource === "ventrue" && cp.source === "wizard");

check("лист 4 после загрузки не изменился",
  !L4.features.some((f) => f.name === "Голос крови") &&
  !L4.resources.some((r) => r.id === "bloodvoice") &&
  !L4.spells.list.some((s) => s.name === "Очарование монстра") &&
  !L4.spells.list.find((s) => s.name === "Очарование личности").free &&
  !L4.bloodVoice);
check("DOM листа 4: в «Сородиче» нет «Голоса крови»",
  els.sheetFeatures.innerHTML.indexOf("Голос крови") < 0);
check("DOM листа 4: на «Крови» нет блока хоумбру",
  els.bloodMain.innerHTML.indexOf("Сладость согласия") < 0);
check("DOM листа 4: в «Магии» нет «Очарования монстра»",
  els.magicList.innerHTML.indexOf("Очарование монстра") < 0);

/* 3. Переключение на 5 уровень работает при достаточном опыте. */
const API = ctx.window.SheetApp;
const st = API.getStore();
st.xp = 6500;
API.setStore(st);
const switched = API.setLevel("5");
const s5 = API.getStore().sheets["5"];
check("переход на лист 5 при 6 500 XP", switched === true && API.getStore().activeLevel === "5");
check("у листа 5 появились счётчики ресурсов хоумбру",
  !!s5 && "bloodvoice" in s5.res && "commandFlesh" in s5.res);
check("DOM листа 5: «Голос крови» в «Сородиче»",
  els.sheetFeatures.innerHTML.indexOf("Голос крови") >= 0 &&
  els.sheetFeatures.innerHTML.indexOf("Сородич · 5 уровень") >= 0);
check("DOM листа 5: «Кровь» показывает блок с 4 частями",
  ["Кровь говорит", "Сладость согласия", "Приказ плоти", "Взгляд хищника"].every(
    (n) => els.bloodMain.innerHTML.indexOf(n) >= 0));
check("DOM листа 5: на «Крови» есть «Сладость согласия» и кнопки костей",
  els.bloodMain.innerHTML.indexOf("sweetFeed") >= 0 &&
  els.bloodMain.innerHTML.indexOf("Кость Хитов к10") >= 0);
check("DOM листа 5: на «Бою» появились ресурсы и «Взгляд хищника»",
  els.combatResources.innerHTML.indexOf("Кровь говорит") >= 0 &&
  els.combatResources.innerHTML.indexOf("Приказ плоти") >= 0 &&
  els.combatResources.innerHTML.indexOf("Взгляд хищника") >= 0);
check("DOM листа 5: «Очарование личности» — и ячейка, и бесплатно",
  els.magicList.innerHTML.indexOf("Очарование монстра") >= 0 &&
  els.magicList.innerHTML.indexOf("ресурс «Кровь говорит»") >= 0 &&
  /data-act="cast"[^>]*data-i="[0-9]+"[^>]*data-slot="1"/.test(els.magicList.innerHTML) &&
  /data-act="castFree"/.test(els.magicList.innerHTML));

/* 4. Кнопки и переключатели на листе 5. */
clickHandler({ target: { closest: () => ({ dataset: { act: "hunterGaze" } }) } });
check("переключатель «Зверь активен» включает помеху в «Магии»",
  API.getState().hunterGaze === true &&
  (els.magicList.innerHTML.match(/спас\. с помехой/g) || []).length >= 3);
clickHandler({ target: { closest: () => ({ dataset: { act: "gazeFail" } }) } });
check("«Цель преуспела» включает Голод на «Крови»",
  API.getState().gazeHunger === true && els.bloodMain.innerHTML.indexOf("Погасить за 1") >= 0);
clickHandler({ target: { closest: () => ({ dataset: { act: "gazeMinute" } }) } });
check("«Прошла минута» снимает Голод", API.getState().gazeHunger === false);
clickHandler({ target: { closest: () => ({ dataset: { act: "bloodSpend" } }) } });
const usedBefore = API.getState().res.blood;
clickHandler({ target: { closest: () => ({ dataset: { act: "sweetFeed", die: "6" } }) } });
check("«Сладость согласия»: к6=6 → +2 крови",
  usedBefore === 1 && API.getState().res.blood === 0 &&
  API.getState().log[0].text.indexOf("Сладость согласия") >= 0,
  "log: " + API.getState().log[0].text);

const back = API.setLevel("4");
const s4 = API.getStore().sheets["4"];
check("возврат на лист 4 без ресурсов хоумбру",
  back === true && API.getStore().activeLevel === "4" &&
  !!s4 && !("bloodvoice" in s4.res) && !("commandFlesh" in s4.res));
check("DOM листа 4 после возврата снова без хоумбру",
  els.sheetFeatures.innerHTML.indexOf("Голос крови") < 0 &&
  els.bloodMain.innerHTML.indexOf("Сладость согласия") < 0 &&
  els.magicList.innerHTML.indexOf("Очарование монстра") < 0);

console.log(cases.join("\n"));
const failed = cases.filter((c) => c.startsWith("FAIL"));
console.log(failed.length ? "\nПровалов: " + failed.length : "\nВсе проверки пройдены: " + cases.length);
process.exit(failed.length ? 1 : 0);
