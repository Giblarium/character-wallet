// Сборка PWA из общего ядра и профилей.
// node tools/build.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import argentos from "../src/profiles/argentos/profile.mjs";
import elanor from "../src/profiles/elanor/profile.mjs";
import merrick from "../src/profiles/merrick/profile.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");
const checkOnly = process.argv.includes("--check");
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

function read(rel) {
  return fs.readFileSync(path.join(srcDir, rel), "utf8");
}

function lookup(obj, keyPath) {
  return keyPath.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

function renderTemplate(text, profile, partialDir) {
  // Простые условные блоки без вложенности: {{#if path}}...{{/if}}, {{#unless path}}...{{/unless}}.
  let out = text;
  const ifRe = /\{\{#if\s+([\w.]+)\}\}([\s\S]*?)\{\{\/if\}\}/g;
  const unlessRe = /\{\{#unless\s+([\w.]+)\}\}([\s\S]*?)\{\{\/unless\}\}/g;
  out = out.replace(ifRe, (_, key, body) => (lookup(profile, key) ? body : ""));
  out = out.replace(unlessRe, (_, key, body) => (lookup(profile, key) ? "" : body));
  out = out.replace(/\{\{>\s*([^}]+?)\s*\}\}/g, (_, name) => {
    return fs.readFileSync(path.join(partialDir, name.trim()), "utf8").trimEnd();
  });
  out = out.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const value = lookup(profile, key);
    if (value === undefined) throw new Error(`Неизвестный токен шаблона: ${key}`);
    return String(value);
  });
  if (/\{\{[#/>]?/.test(out)) {
    throw new Error("В шаблоне остались нераскрытые токены");
  }
  return out;
}

function injectFeatures(coreText, profile, featureMap) {
  const marker = "/* __PROFILE_FEATURE_CODE__ */";
  if (!coreText.includes(marker)) throw new Error("Нет маркера вставки фич");
  const blocks = featureMap
    .filter(([flag]) => profile.features[flag])
    .map(([, rel]) => `/* --- ${rel} --- */\n${read(rel).trim()}\n`);
  return coreText.replace(marker, blocks.join("\n"));
}

function buildProfile(profile, outRoot) {
  const profileDir = path.join(srcDir, "profiles", profile.id);
  const outDir = path.join(outRoot, profile.distName);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const themeCss = fs.readFileSync(path.join(profileDir, "theme.css"), "utf8").trimEnd();
  const appCss = read("core/app.css").trimEnd();
  const template = read("core/index.html");
  const partialDir = path.join(profileDir, "partials");
  const html = renderTemplate(
    template
      .replace("{{themeCss}}", themeCss)
      .replace("{{appCss}}", appCss)
      .replace("{{profileJson}}", JSON.stringify(profile)),
    profile,
    partialDir
  );
  fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");

  fs.copyFileSync(path.join(srcDir, "core", "sheet.css"), path.join(outDir, "sheet.css"));
  fs.copyFileSync(path.join(srcDir, "core", "sync.js"), path.join(outDir, "sync.js"));
  for (const file of ["items-data.js", "cantrips-data.js", "sheet-data.js", "manifest.webmanifest", "portrait.webp", "icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
    const srcFile = path.join(profileDir, file);
    if (!fs.existsSync(srcFile)) continue;
    fs.copyFileSync(srcFile, path.join(outDir, file));
  }

  const wallet = injectFeatures(read("core/wallet.js"), profile, WALLET_FEATURES);
  const sheet = injectFeatures(read("core/sheet.js"), profile, SHEET_FEATURES);
  fs.writeFileSync(path.join(outDir, "wallet.js"), wallet, "utf8");
  fs.writeFileSync(path.join(outDir, "sheet.js"), sheet, "utf8");

  const sw = renderTemplate(
    read("core/sw.js").replace(/\{\{APP_ID\}\}/g, profile.id),
    profile,
    partialDir
  );
  fs.writeFileSync(path.join(outDir, "sw.js"), sw, "utf8");
}

function listFiles(dir, base = dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...listFiles(full, base));
    else result.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return result.sort();
}

function compareDirs(expected, actual) {
  const expFiles = listFiles(expected);
  const actFiles = fs.existsSync(actual) ? listFiles(actual) : [];
  const problems = [];
  for (const f of expFiles) {
    if (!actFiles.includes(f)) { problems.push(`нет файла dist/${f}`); continue; }
    const a = fs.readFileSync(path.join(expected, f));
    const b = fs.readFileSync(path.join(actual, f));
    if (!a.equals(b)) problems.push(`отличается dist/${f}`);
  }
  for (const f of actFiles) {
    if (!expFiles.includes(f)) problems.push(`лишний файл dist/${f}`);
  }
  return problems;
}

if (checkOnly) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "character-wallet-"));
  try {
    for (const profile of profiles) buildProfile(profile, tmp);
    const problems = [];
    for (const profile of profiles) {
      problems.push(...compareDirs(path.join(tmp, profile.distName), path.join(distDir, profile.distName))
        .map((x) => `${profile.distName}: ${x}`));
    }
    const expectedTop = profiles.map((p) => p.distName).sort();
    const actualTop = fs.existsSync(distDir)
      ? fs.readdirSync(distDir).filter((x) => fs.statSync(path.join(distDir, x)).isDirectory()).sort()
      : [];
    if (expectedTop.join(",") !== actualTop.join(",")) {
      problems.push(`состав dist/: ${actualTop.join(", ")} вместо ${expectedTop.join(", ")}`);
    }
    if (problems.length) {
      console.error("dist/ неактуален — выполните node tools/build.mjs:");
      for (const p of problems) console.error("  - " + p);
      process.exit(1);
    }
    console.log("dist/ актуален для всех профилей.");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
} else {
  for (const profile of profiles) buildProfile(profile, distDir);
  console.log("Собрано: " + profiles.map((p) => "dist/" + p.distName).join(", "));
}
