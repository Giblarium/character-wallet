/* Профиль «Аргентос»: миграции старого формата кошелька (v1 → v4). */

function legacyInventorySeed() {
  const root = window.ARGENTOS || {};
  let level = root;
  if (root.levels) {
    const active = window.SheetApp && window.SheetApp.getStore
      ? String(window.SheetApp.getStore().activeLevel)
      : String(root.current);
    level = root.levels[active] || root.levels[String(root.current)] || {};
  }
  const seed = (level && level.inventorySeed) || { items: [], magic: [], treasures: [] };
  return {
    items: (seed.items || []).map(x => Object.assign({}, x)),
    magic: (seed.magic || []).map(x => Object.assign({}, x)),
    treasures: (seed.treasures || []).map(x => Object.assign({}, x))
  };
}

function migrateInventory(s) {
  const seed = legacyInventorySeed();
  const moved = [];
  const isMoved = name => {
    const n = normItem(name);
    return n.indexOf("камень послания (валерия") === 0 ||
      n.indexOf("камень послания (валентина") === 0 ||
      n === "развивающийся плащ" ||
      n === "бутылка с бесконечным кофе" ||
      n === "удобный мешок специй хеварда" ||
      n === "лопаты";
  };
  const fixedName = name => normItem(name).indexOf("камень послания (валерия") === 0
    ? "Камень послания (Валентина — Зарим Аль Дамир)"
    : String(name || "").trim();

  s.items = Array.isArray(s.items) ? s.items : [];
  s.magic = Array.isArray(s.magic) ? s.magic : [];
  s.treasures = Array.isArray(s.treasures) ? s.treasures : [];

  s.magic = s.magic.filter(r => {
    if (r && isMoved(r.item)) {
      moved.push({ item: fixedName(r.item), note: r.effect || "", owner: r.owner || "" });
      return false;
    }
    return true;
  });

  seed.items.forEach(it => {
    if (!s.items.some(x => normItem(x.item) === normItem(it.item))) s.items.push(Object.assign({}, it));
  });
  moved.forEach(it => {
    if (!s.items.some(x => normItem(x.item) === normItem(it.item))) s.items.push(it);
  });

  if (!s.magic.length) s.magic = seed.magic;
  if (!s.magic.some(x => normItem(x.item) === "хрустальный клинок")) {
    const blade = seed.magic.filter(x => normItem(x.item) === "хрустальный клинок")[0];
    if (blade) s.magic.push(Object.assign({}, blade));
  }
  const blade = s.magic.filter(x => normItem(x.item) === "хрустальный клинок")[0];
  if (blade && !String(blade.effect || "").trim()) {
    blade.effect = "Рапира · +1к8 излучением · 3 заряда (1к3 на рассвете) · заряд лечит на урон излучением";
  }

  if (!s.treasures.some(x => normItem(x.item) === "драгоценные камни")) {
    s.treasures.push({ item: "Драгоценные камни", value: "", owner: "Аргентос" });
  }
}

function migrateInventoryV4(s) {
  const seed = legacyInventorySeed();
  const defaults = seed.items.concat(seed.magic);
  const apply = (rows, table) => {
    rows.forEach(r => {
      if (!r || typeof r !== "object") return;
      if (r.weight == null || r.weight === "") {
        const name = normItem(r.item);
        const effect = normItem(r.effect);
        const hit = defaults.filter(x => normItem(x.item) === name && (table !== "magic" || !effect || normItem(x.effect) === effect))[0] ||
          defaults.filter(x => normItem(x.item) === name)[0];
        if (hit && hit.weight != null) {
          r.weight = hit.weight;
          if (hit.qty != null && (r.qty == null || r.qty === "")) r.qty = hit.qty;
        }
      }
      normalizeWeight(r, table === "magic" ? "effect" : "note");
    });
  };
  apply(s.items, "items");
  apply(s.magic, "magic");
}

function legacyNormalizeWallet(s) {
  s.wallets = Array.isArray(s.wallets) ? s.wallets : [];
  s.items = Array.isArray(s.items) ? s.items : [];
  s.treasures = Array.isArray(s.treasures) ? s.treasures : [];
  s.magic = Array.isArray(s.magic) ? s.magic : [];
  s.journal = Array.isArray(s.journal) ? s.journal : [];
  if (!s.version || s.version < 2) {
    const verrak = s.wallets.filter(w => w && (w.id === "verrak" || w.name === "Веррак"))[0];
    const prygun = s.wallets.filter(w => w && w.id === "prygun")[0];
    if (verrak && prygun) {
      ["mm", "sm", "zm"].forEach(k => {
        prygun.coins = prygun.coins || {};
        prygun.coins[k] = String(num(prygun.coins[k]) + num(verrak.coins && verrak.coins[k]));
      });
      prygun.lk = String(num(prygun.lk) + num(verrak.lk));
      s.wallets = s.wallets.filter(w => w !== verrak);
    } else if (verrak) {
      verrak.id = "prygun"; verrak.name = "Прыгун"; verrak.role = "интендант · финансы и торговля";
    }
    s.wallets = s.wallets.filter(w => w && w.id !== "verrak" && w.name !== "Веррак");
    WALLET_SEED.forEach(seed => {
      if (!s.wallets.some(w => w && w.id === seed.id)) s.wallets.push(seedWallet(seed));
    });
    const order = WALLET_SEED.map(x => x.id);
    const rank = id => { const i = order.indexOf(id); return i < 0 ? 99 : i; };
    s.wallets.sort((a, b) => rank(a.id) - rank(b.id));
    [...s.treasures, ...s.magic].forEach(r => { if (r && r.owner === "Веррак") r.owner = "Прыгун"; });
    s.version = 2;
  }
  if (!s.version || s.version < 3) { migrateInventory(s); s.version = 3; }
  if (!s.version || s.version < 4) { migrateInventoryV4(s); s.version = 4; }
}
