// Проверяет статические данные профиля merrick (без внешних файлов).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import profile from "../../src/profiles/merrick/profile.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const sheetPath = path.resolve(here, "../../src/profiles/merrick/sheet-data.js");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(sheetPath, "utf8"), sandbox, { filename: "sheet-data.js" });
const root = sandbox.window.MERRICK;
const sheet = root && root.levels ? root.levels[String(root.current)] : null;
if (!sheet) {
  console.error("Не удалось получить лист Меррика из sheet-data.js");
  process.exit(1);
}

const problems = [];
const ok = [];
function check(label, cond, detail = "") {
  if (cond) ok.push(label);
  else problems.push(label + (detail ? ": " + detail : ""));
}

check("профиль merrick", profile.id === "merrick" && profile.distName === "merrick");
check("текущий уровень 3", root.current === 3);
check("в levels только лист 3 уровня (без фиктивного 4)", Object.keys(root.levels).join(",") === "3", Object.keys(root.levels).join(","));
check("таблица опыта: 20 уровней", root.xpTable.length === 20 && root.xpTable[2] === 900 && root.xpTable[3] === 2700);
check("имя", sheet.meta.name === "Меррик Скромный");
check("вид", sheet.meta.race === "Свояк (Шэдоумур)");
check("класс и подкласс", sheet.meta.classLine === "Плут 3 · Клинок душ");
check("предыстория", sheet.meta.background === "Ремесленник");
check("мировоззрение", sheet.meta.alignment === "Законно-нейтральный");
check("уровень и БМ", sheet.meta.level === 3 && sheet.meta.pb === 2);
const langs = ["Общий", "Язык полуросликов", "Драконий", "Воровской жаргон", "Глубинная речь"];
check("пять итоговых языков", JSON.stringify(sheet.meta.languages) === JSON.stringify(langs), JSON.stringify(sheet.meta.languages));

const abilities = sheet.abilities.map((a) => `${a.key}:${a.score}`).join(",");
check("шесть характеристик — черновик 10", abilities === "str:10,dex:10,con:10,int:10,wis:10,cha:10", abilities);
check("владение спасбросками: Ловкость и Интеллект", JSON.stringify(sheet.savesProf) === JSON.stringify(["dex", "int"]));

check("18 навыков", sheet.skills.length === 18, String(sheet.skills.length));
const skillProf = Object.fromEntries(sheet.skills.map((s) => [s.en, s.prof]));
check("экспертность: Скрытность и Ловкость рук", skillProf["stealth"] === 2 && skillProf["sleight of hand"] === 2);
for (const en of ["investigation", "persuasion", "perception", "insight"]) {
  check(`владение навыком ${en}`, skillProf[en] === 1, String(skillProf[en]));
}
const profCount = Object.values(skillProf).filter((v) => v === 2).length;
check("ровно две экспертности", profCount === 2, String(profCount));

check("кости хитов 3к8", sheet.combat.hitDice.total === 3 && sheet.combat.hitDice.pool.length === 1 &&
  sheet.combat.hitDice.pool[0].die === 8 && sheet.combat.hitDice.pool[0].count === 3);
check("тёмное зрение 120", sheet.combat.darkvision === 120 && sheet.combat.blindsight === 0);
check("производные поля заданы для пересчёта",
  sheet.combat.hpBase === 8 && sheet.combat.hpPerLevel === 5 &&
  sheet.combat.acBase === 11 && sheet.combat.initiativeBase === 0 &&
  sheet.combat.passivePerceptionFromWis === true && sheet.combat.passivePerception === 12);
check("базовый максимум хитов черновика 18", sheet.combat.hpMax === 18);

const atk = Object.fromEntries(sheet.attacks.map((a) => [a.name, a]));
for (const name of ["Психический клинок", "Кинжал", "Короткий меч", "Короткий лук"]) {
  const a = atk[name];
  check(`атака ${name}: есть`, !!a);
  if (a) {
    check(`атака ${name}: Ловкость в hit и dmg`, a.hitAbility === "dex" && a.dmgAbility === "dex");
    check(`атака ${name}: формула урона без захардкоженного бонуса`, /^1d\d+$/.test(a.dmg), a.dmg);
  }
}
check("Психический клинок: 1к6 психический", atk["Психический клинок"].dmg === "1d6" && atk["Психический клинок"].type === "психический");
check("свойства Психического клинка в примечании", /Фехтовальное/.test(atk["Психический клинок"].note) &&
  /Отвлекающее/.test(atk["Психический клинок"].note) && /60\/120/.test(atk["Психический клинок"].note));

const specials = sheet.specialActions.map((a) => a.name);
for (const name of ["Коварная атака", "Хитрое действие", "Точное прицеливание", "Психические клинки", "Психический шёпот", "Усиленная псионикой сноровка", "Кости пси-энергии"]) {
  check(`особое действие «${name}»`, specials.includes(name));
}
const sneaky = sheet.specialActions.find((a) => a.name === "Коварная атака");
check("Коварная атака 2к6", sneaky && sneaky.dmg === "2d6");

const psi = sheet.resources.find((r) => r.id === "psi");
check("ресурс psi: 4, long, shortRecover 1", psi && psi.max === 4 && psi.reset === "long" && psi.shortRecover === 1,
  psi ? JSON.stringify(psi) : "нет");
check("ресурс бесплатного шёпота", sheet.resources.some((r) => r.id === "whisperFree" && r.max === 1 && r.reset === "long"));
check("spells: пустой объект нужной формы", sheet.spells &&
  Array.isArray(sheet.spells.slots) && sheet.spells.slots.length === 0 &&
  sheet.spells.preparedLimit === 0 &&
  Array.isArray(sheet.spells.sources) && sheet.spells.sources.length === 0 &&
  Array.isArray(sheet.spells.list) && sheet.spells.list.length === 0 &&
  Array.isArray(sheet.spells.cantrips) && sheet.spells.cantrips.length === 0);

check("есть предыстория", sheet.features.some((f) => f.source === "background" && f.name === "Ремесленник"));
const speciesNames = sheet.features.filter((f) => f.source === "species").map((f) => f.name);
for (const name of ["Свояк (Шэдоумур)", "Тёмное зрение", "Храбрый", "Проворство полуросликов", "Удача", "Естественная скрытность"]) {
  check(`вид: «${name}»`, speciesNames.includes(name));
}
const crafter = sheet.features.find((f) => f.source === "feat" && f.id === "crafter");
check("черта Мастеровой с id crafter", !!crafter && crafter.name === "Мастеровой");
check("Мастеровой: инструменты ткача, слесаря, плотника", crafter && /ткача/.test(crafter.text) && /слесаря/.test(crafter.text) && /плотника/.test(crafter.text));
const featIds = sheet.features.filter((f) => f.source === "feat" && f.id).map((f) => f.id);
check("ссылки на черты существуют", sheet.features.filter((f) => f.ref).every((f) => featIds.includes(f.ref)));
const classNames = sheet.features.filter((f) => f.source === "class").map((f) => f.name);
for (const name of ["Коварная атака", "Оружейное мастерство", "Воровской жаргон", "Экспертность", "Хитрое действие"]) {
  check(`класс: «${name}»`, classNames.includes(name));
}
const subNames = sheet.features.filter((f) => f.source === "subclass").map((f) => f.name);
for (const name of ["Псионическая сила", "Усиленная псионикой сноровка", "Психический шёпот", "Психические клинки", "Точное прицеливание"]) {
  check(`подкласс: «${name}»`, subNames.includes(name));
}

check("личность заполнена", sheet.personality && sheet.personality.appearance && sheet.personality.traits &&
  sheet.personality.ideals && sheet.personality.bonds && sheet.personality.flaws);

const inv = sheet.inventorySeed.items;
check("инвентарь: 11 позиций", inv.length === 11, String(inv.length));
check("инвентарь: весь у Меррика", inv.every((it) => it.owner === "Меррик"));
const invText = inv.map((it) => `${it.item} x${it.qty || 1}`).join("; ");
for (const token of ["Кожаный доспех", "Кинжал x2", "Короткий меч", "Короткий лук", "Стрелы", "Колчан",
  "Воровские инструменты", "Набор взломщика", "Инструменты кузнеца", "Кошель x2", "Дорожная одежда"]) {
  check(`инвентарь: ${token}`, invText.includes(token), invText);
}

const ps = sheet.psionics;
check("данные псионики есть", !!ps && Array.isArray(ps.abilities));
const psNames = (ps && ps.abilities || []).map((a) => a.name);
for (const name of ["Усиленная псионикой сноровка", "Психический шёпот", "Психические клинки", "Точное прицеливание"]) {
  check(`псионика: «${name}»`, psNames.includes(name));
}
check("псионика: кубики и кнопки бросков", ps && ps.resources.includes("psi") && ps.resources.includes("whisperFree") &&
  ps.rollButtons.some((b) => b.formula === "1d6") && ps.rollButtons.some((b) => b.formula === "4d6"));
check("псионика: у способностей есть кнопки", ps && ps.abilities.every((a) => Array.isArray(a.actions) && a.actions.length > 0));
check("псионика: шёпот использует бесплатный ресурс и psi", ps && ps.abilities.find((a) => a.id === "whisper").actions[0].freeResource === "whisperFree" &&
  ps.abilities.find((a) => a.id === "whisper").actions[0].costResource === "psi");

const merrickWallet = profile.walletSeed.find((w) => w.id === "merrick");
check("кошелёк Меррика: 40 зм", !!merrickWallet && merrickWallet.coins && Number(merrickWallet.coins.zm) === 40,
  JSON.stringify(merrickWallet && merrickWallet.coins));
check("партийная касса в кошельке", profile.walletSeed.some((w) => w.id === "party"));

if (problems.length) {
  console.error("Расхождения данных Меррика:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`Данные Меррика проверены: ${ok.length} проверок. Уровень ${sheet.meta.level}.`);
