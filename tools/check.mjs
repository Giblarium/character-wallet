// Проверка репозитория: актуальность dist/, профили, данные и проверки механики.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import argentos from "../src/profiles/argentos/profile.mjs";
import elanor from "../src/profiles/elanor/profile.mjs";
import merrick from "../src/profiles/merrick/profile.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const profiles = [argentos, elanor, merrick];
const SHEET_FEATURES = [
  ["homebrew", "features/homebrew.js"],
  ["dragon", "features/dragon.js"],
  ["blood", "features/blood.js"],
  ["gauntlets", "features/gauntlets.js"],
  ["legacyMagic", "features/legacy-magic.js"],
  ["psionics", "features/psionics.js"]
];
const WALLET_FEATURES = [
  ["lk", "features/lk.js"],
  ["legacyWallet", "features/legacy-wallet.js"]
];
const problems = [];
const ok = [];

function check(label, cond, detail = "") {
  if (cond) ok.push(label);
  else problems.push(label + (detail ? ": " + detail : ""));
}

function loadWindow(file) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  return sandbox.window;
}

// 1. Сборка совпадает с исходниками.
try {
  execFileSync(process.execPath, [path.join(root, "tools", "build.mjs"), "--check"], { cwd: root, stdio: "pipe" });
  ok.push("dist/ соответствует исходникам");
} catch (e) {
  problems.push("dist/ не соответствует исходникам (node tools/build.mjs): " + String(e.stderr || e.message).trim());
}

// 2. Профили и их различия.
const ids = profiles.map((p) => p.id);
check("id профилей уникальны", new Set(ids).size === ids.length);
const sheetKeys = profiles.map((p) => p.sheetKey);
const walletKeys = profiles.map((p) => p.walletKey);
const walletEvents = profiles.map((p) => p.walletEvent);
check("ключи листов уникальны", new Set(sheetKeys).size === sheetKeys.length, sheetKeys.join(", "));
check("ключи кошельков уникальны", new Set(walletKeys).size === walletKeys.length, walletKeys.join(", "));
check("события кошельков уникальны", new Set(walletEvents).size === walletEvents.length);
check("ключи Аргентоса сохранены", argentos.sheetKey === "argentos-sheet-v1" && argentos.walletKey === "argentos-wallet-v2");
check("ключи Эланор сохранены", elanor.sheetKey === "elanor-sheet-v1" && elanor.walletKey === "elanor-wallet-v1");
check("ключи Меррика заданы", merrick.sheetKey === "merrick-sheet-v1" && merrick.walletKey === "merrick-wallet-v1");
check("приложения экспорта уникальны", new Set(profiles.map((p) => p.exportApp)).size === profiles.length);
check("наборы фич не смешаны",
  argentos.features.dragon && argentos.features.lk &&
  !elanor.features.dragon && elanor.features.blood && elanor.features.gauntlets && elanor.features.preparedSpells &&
  !argentos.features.preparedSpells && !elanor.features.lk && !argentos.features.blood &&
  merrick.features.psionics && merrick.features.editableAbilities && !merrick.features.blood &&
  !merrick.features.dragon && !merrick.features.lk && !merrick.features.preparedSpells &&
  !elanor.features.psionics && !argentos.features.psionics && !elanor.features.editableAbilities && !argentos.features.editableAbilities);
check("Меррик: вкладка «Псионика»", merrick.ui.featureTab.id === "psionics" && merrick.ui.featureTab.label === "Псионика");
check("опыт отключён только у Аргентоса", argentos.features.xp === false && elanor.features.xp === true && merrick.features.xp === true);
check("лимит настроек: Аргентос 3", argentos.attunementLimit === 3);
check("лимит настроек: Эланор 5", elanor.attunementLimit === 5);
check("лимит настроек: Меррик 3", merrick.attunementLimit === 3);
check("версия задана у всех профилей", profiles.every((p) => !!p.appVersion), profiles.map((p) => p.appVersion).join("/"));
check("версии профилей совпадают", new Set(profiles.map((p) => p.appVersion)).size === 1);

// 3. Данные и каталоги профилей.
for (const p of profiles) {
  const dir = path.join(root, "src", "profiles", p.id);
  const data = loadWindow(path.join(dir, "sheet-data.js"));
  const rootData = data[p.dataGlobal];
  check(`${p.id}: sheet-data.js задаёт window.${p.dataGlobal}`, !!(rootData && rootData.levels));
  check(`${p.id}: current есть в levels`, !!(rootData && rootData.levels && rootData.levels[String(rootData.current)]));
  const items = loadWindow(path.join(dir, "items-data.js"));
  const itemsList = items[p.walletItemsGlobal];
  check(`${p.id}: items-data.js задаёт window.${p.walletItemsGlobal}`, Array.isArray(itemsList) && itemsList.length > 0);
  check(`${p.id}: manifest содержит имя`, JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8")).name.length > 0);
  if (p.features.preparedSpells) {
    const cat = loadWindow(path.join(dir, "cantrips-data.js")).ELANOR_CANTRIPS || [];
    const keys = new Set(cat.map((c) => c.en));
    check(`${p.id}: каталог заговоров волшебника (20)`, cat.length === 20, String(cat.length));
    check(`${p.id}: каталог покрывает известные заговоры`, (rootData.levels[String(rootData.current)].spells.cantrips || []).every((c) => keys.has(c.en)));
  }
  check(`${p.id}: portrait на месте`, fs.statSync(path.join(dir, "portrait.webp")).size > 0);
}

// 4. Собранные dist-каталоги.
for (const p of profiles) {
  const out = path.join(root, "dist", p.distName);
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  check(`${p.id}: в index.html нет нераскрытых токенов`, !/\{\{[#/>]?/.test(html));
  check(`${p.id}: index.html подключает wallet.js и sheet.js`, html.includes('src="wallet.js"') && html.includes('src="sheet.js"'));
  check(`${p.id}: index.html подключает sync.js`, html.includes('src="sync.js"'));
  check(`${p.id}: в index.html есть панель синхронизации`, html.includes('id="syncPanel"'));
  check(`${p.id}: index.html содержит профиль ${p.id}`, html.includes(`"id":"${p.id}"`));
  check(`${p.id}: в меню «Данные» есть версия приложения`, html.includes('id="appVersion"') && html.includes(`"appVersion":"${p.appVersion}"`));
  check(`${p.id}: index.html содержит вкладку ${p.ui.featureTab.id}`,
    html.includes(`data-tab="${p.ui.featureTab.id}"`) && html.includes(`id="tab-${p.ui.featureTab.id}"`));
  const sw = fs.readFileSync(path.join(out, "sw.js"), "utf8");
  check(`${p.id}: sw.js кэширует wallet.js`, sw.includes('"./wallet.js"'));
  check(`${p.id}: sw.js кэширует sync.js`, sw.includes('"./sync.js"'));
  check(`${p.id}: sw.js не кэширует /api/`, sw.includes('url.pathname.startsWith("/api/")'));
  check(`${p.id}: sw.js содержит app-id`, sw.includes(`const CACHE = "${p.id}-app-v1";`));
  check(`${p.id}: sw.js ${p.features.preparedSpells ? "кэширует" : "не кэширует"} cantrips-data.js`,
    sw.includes('"./cantrips-data.js"') === !!p.features.preparedSpells);
  const sheet = fs.readFileSync(path.join(out, "sheet.js"), "utf8");
  const wallet = fs.readFileSync(path.join(out, "wallet.js"), "utf8");
  const sync = fs.readFileSync(path.join(out, "sync.js"), "utf8");
  check(`${p.id}: sync.js содержит клиент синхронизации`, sync.includes("window.SheetSync") && sync.includes("/characters/"));
  check(`${p.id}: sheet.js содержит своё ядро`, sheet.includes(`window.APP_PROFILE`) && sheet.includes("window.SheetApp"));
  check(`${p.id}: wallet.js содержит своё ядро`, wallet.includes("window.APP_PROFILE") && wallet.includes("window.WalletApp"));
  for (const [flag, rel] of SHEET_FEATURES) {
    if (p.features[flag]) {
      check(`${p.id}: подключена фича ${rel}`, sheet.includes(`/* --- ${rel} --- */`));
    } else {
      check(`${p.id}: нет чужой фичи ${rel}`, !sheet.includes(`/* --- ${rel} --- */`));
    }
  }
  for (const [flag, rel] of WALLET_FEATURES) {
    if (p.features[flag]) {
      check(`${p.id}: подключена фича ${rel}`, wallet.includes(`/* --- ${rel} --- */`));
    } else {
      check(`${p.id}: нет чужой фичи ${rel}`, !wallet.includes(`/* --- ${rel} --- */`));
    }
  }
}

// 5. Проверки данных и механики профилей.
const scripts = [
  ["tools/checks/check-homebrew.mjs", true],
  ["tools/checks/check-levels.mjs", true],
  ["tools/checks/check-sheet-data-merrick.mjs", true],
  ["tools/checks/check-merrick.mjs", true],
  ["tools/checks/check-ui.mjs", true],
  ["tools/checks/check-sync.mjs", true],
  ["tools/checks/check-sheet-data-argentos.mjs", fs.existsSync(path.join(root, "..", "..", "phb2014", "campaigns", "chronicles", "character", "character.json"))],
  ["tools/checks/check-sheet-data-elanor.mjs", fs.existsSync(path.join(root, "..", "..", "phb2024", "characters", "tiefling-wizard-bladesinger-lvl4.json"))]
];
for (const [script, available] of scripts) {
  if (!available) continue;
  try {
    execFileSync(process.execPath, [path.join(root, script)], { cwd: root, stdio: "pipe" });
    ok.push(script);
  } catch (e) {
    problems.push(`${script}: ${String(e.stdout || e.stderr || e.message).trim().split("\n").slice(-6).join(" | ")}`);
  }
}

// 6. Серверный API синхронизации (stdlib Python).
try {
  const py = process.platform === "win32" ? "python" : "python3";
  execFileSync(py, [path.join(root, "server", "test_wallet_api.py")], { cwd: root, stdio: "pipe" });
  ok.push("server/test_wallet_api.py");
} catch (e) {
  problems.push("server/test_wallet_api.py: " + String(e.stdout || e.stderr || e.message).trim().split("\n").slice(-6).join(" | "));
}

if (problems.length) {
  console.error("Проверки не пройдены:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`Все проверки пройдены: ${ok.length}.`);
