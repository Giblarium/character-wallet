// Сверяет sheet-data.js с characters/tiefling-wizard-bladesinger-lvl4.json.
// Запуск из корня репозитория: node campaigns/guild-life/app/tools/check-sheet-data.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const charPath = path.resolve(here, "../../../../phb2024/characters/tiefling-wizard-bladesinger-lvl4.json");
const sheetPath = path.resolve(here, "../../src/profiles/elanor/sheet-data.js");

const ref = JSON.parse(fs.readFileSync(charPath, "utf8"));
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(sheetPath, "utf8"), sandbox, { filename: "sheet-data.js" });
const root = sandbox.window.ELANOR;
const sheet = root.levels[String(root.current)];

const problems = [];
const ok = [];
function check(label, actual, expected) {
  if (String(actual) === String(expected)) ok.push(label);
  else problems.push(`${label}: в листе ${actual}, в sheet-data.js ${expected}`);
}

check("уровень", ref.level, sheet.meta.level);
check("бонус мастерства", ref.proficiency_bonus, sheet.meta.pb);
check("максимум хитов", ref.hit_points.average_max, sheet.combat.hpMax);
const dicePool = (sheet.combat.hitDice.pool || [])
  .slice()
  .sort((a, b) => b.die - a.die)
  .map((b) => "к" + b.die + "×" + b.count)
  .join(" + ");
const refPool = (ref.hit_points.hit_dice || [])
  .slice()
  .sort((a, b) => b.die - a.die)
  .map((b) => "к" + String(b.die).replace(/^d/i, "") + "×" + b.count)
  .join(" + ");
check("кости хитов", refPool, dicePool);
check("всего костей хитов", sheet.combat.hitDice.total,
  (sheet.combat.hitDice.pool || []).reduce((n, b) => n + b.count, 0));
check("инициатива", ref.initiative, sheet.combat.initiative);
check("КД", ref.armor_class, sheet.combat.ac);
check("пассивное Восприятие", ref.passive_perception, sheet.combat.passivePerception);
check("тёмное зрение", ref.senses.darkvision, sheet.combat.darkvision);
check("слепое зрение", ref.senses.blindsight, sheet.combat.blindsight);

const ABILITIES = { STR: "str", DEX: "dex", CON: "con", INT: "int", WIS: "wis", CHA: "cha" };
for (const [jsonKey, sheetKey] of Object.entries(ABILITIES)) {
  const src = ref.abilities[jsonKey];
  const dst = sheet.abilities.find((a) => a.key === sheetKey);
  check(`характеристика ${jsonKey}`, src.score, dst.score);
  check(`владение спасброском ${jsonKey}`, !!src.save_proficient, sheet.savesProf.includes(sheetKey));
}

const skills = ref.skills.map((s) => s.name_en.toLowerCase());
for (const sk of sheet.skills) {
  const src = ref.skills.find((s) => String(s.name_en).toLowerCase() === sk.en);
  if (!src) {
    if (sk.prof) problems.push(`навык «${sk.name}»: владение, но в листе его нет`);
    continue;
  }
  check(`навык ${sk.name}`, src.expertise ? 2 : src.proficient ? 1 : 0, sk.prof);
}

const sc = ref.spellcasting;
check("Сл заклинаний волшебника", sc.save_dc, sheet.spells.sources.find((s) => s.id === "wizard").dc);
check("атака заклинанием", sc.attack_bonus, sheet.spells.sources.find((s) => s.id === "wizard").attack);
check("ячейки 1 круга", sc.spell_slots["1"], sheet.spells.slots.find((s) => s.level === 1).max);
check("подкласс: Сл", sc.subclass_spellcasting.save_dc, sheet.spells.sources.find((s) => s.id === "ventrue").dc);
check("подкласс: атака", sc.subclass_spellcasting.attack_bonus, sheet.spells.sources.find((s) => s.id === "ventrue").attack);
check("лимит подготовки", sc.prepared_limit, sheet.spells.preparedLimit);
check("число заклинаний", sc.spells.length + (sc.spellbook || []).filter((b) => !sc.spells.some((s) => s.name === b.name)).length, sheet.spells.list.length + sheet.spells.cantrips.length);
/* Подготовка считается только по книге Волшебника: у Вентру и черты свои бесплатные использования. */
const book = ref.spellcasting.spellbook || sc.spells;
check("подготовлено заклинаний", book.filter((s) => s.prepared).length, sheet.spells.list.filter((s) => s.prepared).length);
check("ритуальных заклинаний", sc.spells.filter((s) => s.ritual).length, sheet.spells.list.filter((s) => s.ritual).length);
const appSpells = sheet.spells.list.concat(sheet.spells.cantrips);
sc.spells.forEach((sp) => {
  const app = appSpells.find((x) => x.name === sp.name);
  if (!app) problems.push(`заклинание «${sp.name}» есть в JSON, но нет в sheet-data.js`);
  else check(`компоненты ${sp.name}`, sp.components, app.components);
});

(ref.attacks || []).forEach((a, i) => {
  const dst = sheet.attacks[i];
  check(`атака ${a.name}`, a.hit, dst ? dst.hit : "нет в sheet-data.js");
});
if (typeof ref.experience !== "number") problems.push("в листе персонажа нет опыта");

const inv = (ref.equipment && ref.equipment.inventory) || [];
const seed = sheet.inventorySeed.items || [];
if (inv.length !== seed.length) {
  problems.push(`инвентарь: в листе ${inv.length} позиций, в sheet-data.js ${seed.length}`);
} else {
  inv.forEach((it, i) => {
    check(`инвентарь ${i + 1}`, it.name, seed[i].item);
    check(`вес инвентаря ${it.name}`, it.weight, seed[i].weight);
  });
}

const blood = sheet.resources.find((r) => r.id === "blood");
const bloodRef = (ref.features.resources || []).find((r) => r.name_en === "Blood Points");
check("максимум пунктов крови", bloodRef.max, blood.max);
check("кости кормления", ref.feeding.dice_count, sheet.feed.dice);
if (sheet.resources.some((r) => r.id === "feeding")) {
  problems.push("Кости кормления не должны быть ресурсом: это пул к6 урона");
}

check("таблица опыта: 20 уровней", 20, root.xpTable.length);
check("порог 3 уровня", 900, root.xpTable[2]);
check("порог 4 уровня", 2700, root.xpTable[3]);
check("уровень «3» сохранён как история", 3, root.levels["3"].meta.level);
check("максимум хитов 3 уровня", 28, root.levels["3"].combat.hpMax);
check("кровь 3 уровня", 2, root.levels["3"].resources.find((r) => r.id === "blood").max);

/* Черты живут в разделе «Черты», классовые умения ссылаются на них через ref. */
const feats = sheet.features.filter((f) => f.source === "feat");
const featIds = feats.map((f) => f.id);
feats.forEach((f) => {
  if (!f.id) problems.push(`черта «${f.name}» без id — на неё нельзя сослаться`);
});
if (new Set(featIds).size !== featIds.length) {
  problems.push("у черт повторяются id: " + featIds.join(", "));
}
sheet.features.filter((f) => f.ref).forEach((f) => {
  if (featIds.indexOf(f.ref) < 0) {
    problems.push(`умение «${f.name}» ссылается на несуществующую черту «${f.ref}»`);
  }
});
((ref.features && ref.features.feats) || []).forEach((rf) => {
  if (feats.some((f) => f.name === rf.name)) ok.push(`черта «${rf.name}» в разделе «Черты»`);
  else problems.push(`черта «${rf.name}» есть в листе персонажа, но не в разделе «Черты»`);
});

/* ---------- 5 уровень (подготовлен): сверяем с lvl5.json с учётом homebrew ---------- */
const ref5Path = path.resolve(here, "../../../../phb2024/characters/tiefling-wizard-bladesinger-lvl5.json");
const ref5 = JSON.parse(fs.readFileSync(ref5Path, "utf8"));
const sheet5 = JSON.parse(JSON.stringify(root.levels["5"]));
(root.homebrew || []).forEach((hb) => {
  if (sheet5.meta.level < hb.minLevel) return;
  if (hb.features) sheet5.features = (sheet5.features || []).concat(JSON.parse(JSON.stringify(hb.features)));
  if (hb.bloodVoice) sheet5.bloodVoice = JSON.parse(JSON.stringify(hb.bloodVoice));
  if (hb.resources) sheet5.resources = (sheet5.resources || []).concat(JSON.parse(JSON.stringify(hb.resources)));
  if (hb.spells) hb.spells.forEach((sp) => sheet5.spells.list.push(JSON.parse(JSON.stringify(sp))));
  if (hb.spellPatches) hb.spellPatches.forEach((p) => {
    sheet5.spells.list.forEach((sp) => { if (sp.name === p.name) Object.assign(sp, JSON.parse(JSON.stringify(p))); });
  });
});
function check5(label, actual, expected) {
  if (String(actual) === String(expected)) ok.push("5 ур.: " + label);
  else problems.push(`5 ур. ${label}: в листе ${actual}, в sheet-data.js ${expected}`);
}
check("текущий лист остаётся 4 (5 только подготовлен)", 4, root.current);
check("уровень 5 заведён", 5, sheet5.meta.level);
check5("уровень", ref5.level, sheet5.meta.level);
check5("бонус мастерства", ref5.proficiency_bonus, sheet5.meta.pb);
check5("максимум хитов", ref5.hit_points.average_max, sheet5.combat.hpMax);
const pool5 = (sheet5.combat.hitDice.pool || []).slice().sort((a, b) => b.die - a.die)
  .map((b) => "к" + b.die + "×" + b.count).join(" + ");
const refPool5 = (ref5.hit_points.hit_dice || []).slice().sort((a, b) => b.die - a.die)
  .map((b) => "к" + String(b.die).replace(/^d/i, "") + "×" + b.count).join(" + ");
check5("кости хитов", refPool5, pool5);
check5("всего костей хитов", sheet5.combat.hitDice.total,
  (sheet5.combat.hitDice.pool || []).reduce((n, b) => n + b.count, 0));
for (const [jsonKey, sheetKey] of Object.entries(ABILITIES)) {
  const src = ref5.abilities[jsonKey];
  const dst = sheet5.abilities.find((a) => a.key === sheetKey);
  check5(`характеристика ${jsonKey}`, src.score, dst.score);
  check5(`владение спасброском ${jsonKey}`, !!src.save_proficient, sheet5.savesProf.includes(sheetKey));
}
for (const sk of sheet5.skills) {
  const src = ref5.skills.find((s) => String(s.name_en).toLowerCase() === sk.en);
  if (src) check5(`навык ${sk.name}`, src.expertise ? 2 : src.proficient ? 1 : 0, sk.prof);
}
check5("пассивное Восприятие", ref5.passive_perception, sheet5.combat.passivePerception);
const sc5 = ref5.spellcasting;
check5("Сл волшебника", sc5.save_dc, sheet5.spells.sources.find((s) => s.id === "wizard").dc);
check5("атака волшебника", sc5.attack_bonus, sheet5.spells.sources.find((s) => s.id === "wizard").attack);
check5("Сл подкласса", sc5.subclass_spellcasting.save_dc, sheet5.spells.sources.find((s) => s.id === "ventrue").dc);
check5("атака подкласса", sc5.subclass_spellcasting.attack_bonus, sheet5.spells.sources.find((s) => s.id === "ventrue").attack);
check5("ячейки 1 круга", sc5.spell_slots["1"], sheet5.spells.slots.find((s) => s.level === 1).max);
check5("лимит подготовки", sc5.prepared_limit, sheet5.spells.preparedLimit);
check5("число заклинаний",
  sc5.spells.length + (sc5.spellbook || []).filter((b) => !sc5.spells.some((s) => s.name === b.name)).length,
  sheet5.spells.list.length + sheet5.spells.cantrips.length);
check5("подготовлено заклинаний",
  (sc5.spellbook || sc5.spells).filter((s) => s.prepared).length,
  sheet5.spells.list.filter((s) => s.prepared).length);
check5("ритуальных заклинаний", sc5.spells.filter((s) => s.ritual).length,
  sheet5.spells.list.filter((s) => s.ritual).length);
const appSpells5 = sheet5.spells.list.concat(sheet5.spells.cantrips);
sc5.spells.forEach((sp) => {
  const app5 = appSpells5.find((x) => x.name === sp.name);
  if (!app5) problems.push(`5 ур.: заклинание «${sp.name}» есть в JSON, но нет в sheet-data.js`);
  else check5(`компоненты ${sp.name}`, sp.components, app5.components);
});
(ref5.attacks || []).forEach((a, i) => {
  const dst = sheet5.attacks[i];
  check5(`атака ${a.name}`, a.hit, dst ? dst.hit : "нет в sheet-data.js");
});
const inv5 = (ref5.equipment && ref5.equipment.inventory) || [];
const seed5 = sheet5.inventorySeed.items || [];
check5("инвентарь: позиций", inv5.length, seed5.length);
const blood5 = sheet5.resources.find((r) => r.id === "blood");
const bloodRef5 = (ref5.features.resources || []).find((r) => r.name_en === "Blood Points");
check5("максимум пунктов крови", bloodRef5.max, blood5.max);
check5("кости кормления", ref5.feeding.dice_count, sheet5.feed.dice);
check5("черта «Охотник на вампиров» в «Чертах»", true,
  sheet5.features.some((f) => f.source === "feat" && f.name === "Охотник на вампиров"));
check5("черта «Концентрация витэ» в «Чертах»", true,
  sheet5.features.some((f) => f.source === "feat" && f.name === "Концентрация витэ"));
check5("умения 5 уровня", true,
  ["Звериная ярость", "Улучшенное кормление", "Голос крови"].every(
    (n) => sheet5.features.some((f) => f.name === n)));
check5("ресурсы «Голоса крови»", true,
  ["bloodvoice", "commandFlesh"].every((id) => sheet5.resources.some((r) => r.id === id)));

if (problems.length) {
  console.error("Расхождения sheet-data.js с листом персонажа:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

console.log(`Сверка пройдена: ${ok.length} проверок. Уровень ${sheet.meta.level}, редакция «2024».`);
