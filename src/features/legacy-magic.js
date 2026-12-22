/* Фича профиля «Аргентос»: магия редакции 2014 (один источник, заговоры и дары). */

function renderMagicLegacy() {
  const top = document.getElementById("magicTop");
  if (!top) return;
  top.innerHTML =
    '<div class="card">' +
      '<div class="qgrid3">' +
        '<div><div class="ql">Сл заклинаний</div><div class="qv">' + D.spells.dc + "</div></div>" +
        '<div><div class="ql">Атака</div><div class="qv">' + fmt(D.spells.attack) + "</div></div>" +
        '<div><div class="ql">Характеристика</div><div class="qv small">' + D.spells.ability + "</div></div>" +
      "</div>" +
      '<div class="hint">Фокусировка: ' + esc(D.spells.focus) + "</div>" +
      '<div class="hint">Заклинания 1-го круга можно творить за ячейку 2-го.</div>' +
      '<div class="hint">В — вербальный, С — соматический, М — материальный компонент.</div>' +
    "</div>" +
    D.spells.slots.map(function (sl) {
      const used = S.slots[sl.level] || 0;
      return '<div class="card slotcard"><div class="reshead"><b>Ячейки ' + sl.level +
        ' круга</b><span class="muted">' + (sl.max - used) + "/" + sl.max + "</span></div>" +
        pipsHTML(used, sl.max, "slot", 'data-level="' + sl.level + '"') + "</div>";
    }).join("");

  const slotBtn = function (i, lvl) {
    const slot = D.spells.slots.filter(function (s) { return s.level === lvl; })[0];
    if (!slot) return "";
    const avail = slot.max - (S.slots[lvl] || 0);
    return '<button class="btn small" data-act="cast" data-i="' + i + '" data-slot="' + lvl + '"' +
      (avail ? "" : " disabled") + ">Ячейка " + lvl + " · " + avail + "/" + slot.max + "</button>";
  };

  document.getElementById("magicList").innerHTML = D.spells.list.map(function (sp, i) {
    const buttons = [];
    if (sp.level === 0) {
      buttons.push('<button class="btn small" data-act="cast" data-i="' + i + '">Сотворить</button>');
    } else {
      buttons.push(slotBtn(i, sp.level));
      if (sp.level === 1) buttons.push(slotBtn(i, 2));
    }
    if (sp.free) {
      const fr = resById(sp.free);
      const freeAvail = fr ? resAvail(fr) : 0;
      buttons.push('<button class="btn small" data-act="castFree" data-i="' + i + '"' +
        (freeAvail ? "" : " disabled") + ">Бесплатно" + (freeAvail ? "" : " · 0") + "</button>");
    }
    if (sp.link) buttons.push('<a class="btn small push" href="' + esc(sp.link) + '" target="_blank" rel="noopener">dnd.su ↗</a>');
    return '<div class="card spell">' +
      '<div class="spellhead"><b>' + esc(sp.name) + '</b><span class="tag">' +
        (sp.level === 0 ? "заговор" : sp.level + " круг") + "</span></div>" +
      '<div class="tags">' + sp.tags.map(function (t) {
        return '<span class="chip">' + esc(t) + "</span>";
      }).join("") + "</div>" +
      '<div class="hint"' + (/зм/.test(sp.components || "") ? ' style="color:var(--gold)"' : "") +
        '>Компоненты: ' + esc(sp.components || "—") + "</div>" +
      '<div class="spelltext">' + esc(sp.text) + "</div>" +
      '<div class="btnrow">' + buttons.join("") + "</div>" +
    "</div>";
  }).join("");

  const gift = function (id) {
    const r = resById(id);
    return '<div class="reshead" style="margin-top:8px"><b>' + esc(r.name) + '</b><span class="muted">' +
      resAvail(r) + "/" + resMax(r) + "</span></div>" +
      pipsHTML(S.res[r.id] || 0, resMax(r), "res", 'data-id="' + r.id + '"') +
      '<div class="hint">' + esc(r.hint) + "</div>";
  };
  const c = D.spells.cantrip;
  document.getElementById("magicExtra").innerHTML =
    '<div class="card spell">' +
      '<div class="spellhead"><b>' + esc(c.name) + '</b><span class="tag">заговор</span></div>' +
      '<div class="hint"' + (/зм/.test(c.components || "") ? ' style="color:var(--gold)"' : "") +
        '>Компоненты: ' + esc(c.components || "—") + "</div>" +
      '<div class="spelltext">' + esc(c.text) + "</div>" +
      (c.link ? '<div class="btnrow"><a class="btn small push" href="' + esc(c.link) +
        '" target="_blank" rel="noopener">dnd.su ↗</a></div>' : "") +
    "</div>" +
    '<div class="card"><b>Дары следопыта</b>' + gift("speakAnimals") + gift("beastSense") + "</div>";
}

function castSpellLegacy(i, free, slotLevel) {
  const sp = D.spells.list[i];
  if (!sp) return;
  if (free) {
    const r = resById(sp.free || "featHeal");
    if (resAvail(r) <= 0) { toastSafe("Бесплатное использование уже потрачено"); return; }
    S.res[r.id] = (S.res[r.id] || 0) + 1;
    pushLog("Бесплатно: " + sp.name);
    commit();
    toastSafe("Применено без ячейки");
    return;
  }
  if (!sp.level) {
    pushLog("Заговор: " + sp.name);
    renderLog();
    toastSafe("Заговор сотворён");
    return;
  }
  const lvl = slotLevel || sp.level;
  if (lvl < sp.level) { toastSafe("Ячейка ниже круга заклинания"); return; }
  const slot = D.spells.slots.filter(function (sl) { return sl.level === lvl; })[0];
  if (!slot) { toastSafe("Нет ячейки " + lvl + " круга"); return; }
  if ((S.slots[lvl] || 0) >= slot.max) { toastSafe("Нет свободных ячеек " + lvl + " круга"); return; }
  S.slots[lvl] = (S.slots[lvl] || 0) + 1;
  pushLog("Ячейка " + lvl + " круга: " + sp.name +
    (lvl > sp.level ? " (заклинание " + sp.level + " круга)" : ""));
  commit();
  toastSafe("Потрачена ячейка " + lvl + " круга");
}
