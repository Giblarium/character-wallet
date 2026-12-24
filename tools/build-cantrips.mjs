// Сборка каталога заговоров волшебника из phb2024/spells/md.
// Запуск: node tools/build-cantrips.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mdDir = path.resolve(root, "../../phb2024/spells/md");
const outPath = path.join(root, "src/profiles/elanor/cantrips-data.js");

if (!fs.existsSync(mdDir)) {
  console.error("Не найден каталог заклинаний: " + mdDir);
  process.exit(1);
}

function field(text, label) {
  const m = text.match(new RegExp("^\\*\\*" + label + ":\\*\\*\\s*(.+?)\\s*$", "m"));
  return m ? m[1].trim() : "";
}

function cleanText(md) {
  return md
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const items = [];
for (const file of fs.readdirSync(mdDir).filter((f) => f.endsWith(".md"))) {
  const src = fs.readFileSync(path.join(mdDir, file), "utf8");
  if (!src.includes("**Уровень:** Заговор") || !src.includes("[Волшебник](/class/wizard)")) continue;
  const lines = src.split(/\r?\n/);
  const titleLine = lines.find((l) => l.startsWith("# ")) || "";
  const tm = titleLine.match(/^#\s+(.+?)\s*\[(.+?)\]\s*$/);
  const name = (tm ? tm[1] : titleLine.replace(/^#\s+/, "")).trim();
  const en = field(src, "Англ.") || (tm ? tm[2].trim() : "");
  const classesIdx = lines.findIndex((l) => l.startsWith("**Классы:**"));
  if (classesIdx < 0) continue;
  let start = classesIdx + 1;
  while (start < lines.length && (lines[start].trim() === "" || lines[start].startsWith("**Подклассы:**"))) start++;
  const text = cleanText(lines.slice(start).join("\n"));
  const castingTime = field(src, "Время сотворения");
  const distance = field(src, "Дистанция");
  const components = field(src, "Компоненты").replace(/\bC\b/g, "С");
  if (!name || !en || !text) {
    console.error("Пропущено (не разобрано): " + file);
    continue;
  }
  items.push({
    name,
    en,
    level: 0,
    tags: [castingTime, distance, components],
    components,
    text
  });
}

items.sort((a, b) => a.name.localeCompare(b.name, "ru"));
const content = "/* Каталог заговоров волшебника (PHB 2024). Сгенерировано tools/build-cantrips.mjs. */\n" +
  "window.ELANOR_CANTRIPS = " + JSON.stringify(items, null, 2) + ";\n";
fs.writeFileSync(outPath, content, "utf8");
console.log("cantrips-data.js: " + items.length + " заговоров");
