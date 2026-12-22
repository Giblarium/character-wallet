/* Фича профиля «Аргентос»: Фроствинг, драконьи формы, дыхание и заклинания. */

function dragonInitSheetState(s) {
  s.death = { succ: 0, fail: 0 };
  s.drake = { hp: D.drake.hp, max: D.drake.hp, element: D.drake.defaultElement || "cold" };
  s.dragon = { active: false, hp: 0, max: 0 };
  s.dragonBreath = { ready: true, last: null };
  s.dspells = {};
  s.attunement = P.defaultAttunement.slice();
  D.dragon.spells.forEach(function (sp) { s.dspells[sp.id] = 0; });
}

function dragonNormalizeSheet(raw, s) {
  const dragRaw = raw.dragon || {};
  const dragon = {
    active: !!dragRaw.active,
    hp: Math.max(0, int(dragRaw.hp, 0)),
    max: Math.max(0, int(dragRaw.max, 0))
  };
  if (dragon.active) {
    dragon.max = Math.max(1, dragon.max);
    dragon.hp = clamp(dragon.hp, 0, dragon.max);
  } else {
    dragon.hp = 0;
    dragon.max = 0;
  }

  const drakeRaw = raw.drake || {};
  const drakeMax = Math.max(1, int(drakeRaw.max, D.drake.hp));
  const drakeHp = clamp(int(drakeRaw.hp, drakeMax), 0, drakeMax);
  const drakeElements = D.drake.elements || [];
  const drakeElementId = drakeElements.some(function (e) { return e.id === drakeRaw.element; })
    ? drakeRaw.element
    : (D.drake.defaultElement || (drakeElements[0] && drakeElements[0].id) || "cold");

  s.death = {
    succ: clamp(int((raw.death || {}).succ, 0), 0, 3),
    fail: clamp(int((raw.death || {}).fail, 0), 0, 3)
  };
  s.drake = { hp: drakeHp, max: drakeMax, element: drakeElementId };
  s.dragon = dragon;
  s.dragonBreath = {
    ready: !(raw.dragonBreath && raw.dragonBreath.ready === false),
    last: raw.dragonBreath && raw.dragonBreath.last != null ? int(raw.dragonBreath.last, 0) : null
  };
  s.attunement = Array.isArray(raw.attunement)
    ? raw.attunement
        .filter(function (n) { return typeof n === "string"; })
        .map(function (n) { return n.trim(); })
        .filter(function (n) { return n; })
        .slice(0, 3)
    : P.defaultAttunement.slice();
  s.dspells = {};
  D.dragon.spells.forEach(function (sp) {
    s.dspells[sp.id] = clamp(int((raw.dspells || {})[sp.id], 0), 0, 1);
  });
}

function drakeElement() {
  const list = D.drake.elements || [];
  return list.filter(function (e) { return e.id === S.drake.element; })[0] ||
    list.filter(function (e) { return e.id === D.drake.defaultElement; })[0] ||
    list[0] || { id: "cold", name: "Холод", dmg: "холодом" };
}
function drakeText(text) {
  return String(text || "").replace(/\{dmg\}/g, drakeElement().dmg);
}

function renderDragon() {
  const frost = document.getElementById("dragonFrost");
  if (!frost) return;
  const pct = S.drake.max ? Math.round((100 * S.drake.hp) / S.drake.max) : 0;
  const el = drakeElement();
  const elements = D.drake.elements || [];

  frost.innerHTML =
    '<div class="card hero"><div class="dragonmark">🐲</div><div class="hero-body">' +
      '<div class="hero-name">' + esc(D.drake.name) + "</div>" +
      '<div class="hero-title">' + esc(D.drake.type) + " · " + esc(el.name) + "</div>" +
      '<div class="hero-meta"><span>' + esc(D.drake.size) + " · КД " + D.drake.ac +
        " · " + D.drake.speed + "</span><span>Иммунитет: " + esc(el.name) + "</span></div>" +
    "</div></div>" +
    '<div class="card"><div class="reshead"><b>Сущность дракона</b><span class="muted">выбор при призыве</span></div>' +
      '<div class="chips">' + elements.map(function (e) {
        return '<button class="chipbtn' + (e.id === el.id ? " on" : "") +
          '" data-act="drakeElement" data-id="' + esc(e.id) + '">' + esc(e.name) + "</button>";
      }).join("") + "</div>" +
      '<div class="hint">Выбранная стихия определяет иммунитет Фроствинга, урон «Усиленных ударов», с 7 ур. — дополнительный урон укуса и сопротивление Аргентоса. С 11 ур. «Дыхание дрейка» выбирает тип независимо. По умолчанию — холод.</div>' +
    "</div>" +
    '<div class="card"><div class="hpline"><span>Хиты</span><span class="hpbig">' +
      S.drake.hp + " / " + S.drake.max + "</span></div>" +
      '<div class="hpbar"><div style="width:' + pct + '%"></div></div>' +
      '<div class="hpctl">' +
        '<button class="btn" data-act="drakeHp" data-d="-5">−5</button>' +
        '<button class="btn" data-act="drakeHp" data-d="-1">−1</button>' +
        '<input data-sfield="drakeHp" inputmode="numeric" value="' + S.drake.hp + '" aria-label="Хиты Фроствинга">' +
        '<button class="btn" data-act="drakeHp" data-d="1">+1</button>' +
        '<button class="btn" data-act="drakeHp" data-d="5">+5</button>' +
      "</div>" +
      '<button class="btn small" data-act="drakeReset" style="margin-top:8px">Восстановить хиты</button>' +
    "</div>" +
    '<div class="card"><div class="abilgrid smallgrid">' + D.drake.abilities.map(function (a) {
      return '<div class="abil"><div class="an">' + a.name + '</div><div class="as">' + a.score +
        '</div><div class="am">' + fmt(mod(a.score)) + "</div></div>";
    }).join("") + "</div>" +
      '<div class="hint">Спасброски: ' + esc(D.drake.saves) + "</div>" +
      '<div class="hint">' + esc(D.drake.senses) + "</div>" +
      '<div class="hint">Языки: ' + esc(D.drake.languages) + "</div>" +
      '<div class="hint">Укус: ' + fmt(D.drake.bite.hit) + " / " + D.drake.bite.dmg.replace("d", "к") + "</div>" +
      '<button class="btn small" data-act="atkHit" data-hit="' + D.drake.bite.hit +
        '" data-name="Укус Фроствинга" style="margin-top:6px">Атака укусом</button> ' +
      '<button class="btn small" data-act="atkDmg" data-dmg="' + D.drake.bite.dmg +
        '" data-type="колющий" data-name="Укус Фроствинга">Урон</button>' +
    "</div>" +
    '<div class="card"><b>Реакция</b><div class="spelltext">' + esc(drakeText(D.drake.reaction)) + "</div></div>" +
    '<div class="card"><b>Снаряжение и топливо</b><div class="hint">' + esc(D.drake.gear) +
      "</div><div class=\"hint\">" + esc(D.drake.fuel) + "</div></div>";

  document.getElementById("dragonProgress").innerHTML =
    '<div class="card"><table><thead><tr><th>Уровень</th><th>Размер</th><th>Что меняется</th></tr></thead><tbody>' +
    D.drake.progression.map(function (p) {
      return "<tr><td>" + esc(p.level) + "</td><td>" + esc(p.size) + "</td><td>" +
        esc(drakeText(p.text)) + "</td></tr>";
    }).join("") + "</tbody></table></div>";

  const active = S.dragon.active;
  const previewMax = S.hp.current * D.dragon.coefficient;
  const form = document.getElementById("dragonForm");
  form.innerHTML =
    '<div class="card">' +
      '<div class="spellhead"><b>' + esc(D.dragon.name) + '</b><span class="tag">' +
        (active ? "активен" : "не активен") + "</span></div>" +
      (active
        ? '<div class="hpline"><span>Хиты формы</span><span class="hpbig">' + S.dragon.hp +
          " / " + S.dragon.max + "</span></div>" +
          '<div class="hpctl">' +
            '<button class="btn" data-act="dragonHp" data-d="-5">−5</button>' +
            '<button class="btn" data-act="dragonHp" data-d="-1">−1</button>' +
            '<input data-sfield="dragonHp" inputmode="numeric" value="' + S.dragon.hp + '" aria-label="Хиты драконьей формы">' +
            '<button class="btn" data-act="dragonHp" data-d="1">+1</button>' +
            '<button class="btn" data-act="dragonHp" data-d="5">+5</button>' +
          "</div>" +
          '<button class="btn small" data-act="dragonOff" style="margin-top:8px">Вернуться (÷' +
            D.dragon.coefficient + ", истощение +1)</button>"
        : '<div class="hint">При активации хиты формы = текущие × ' + D.dragon.coefficient +
          " = " + previewMax + ".</div>" +
          '<button class="btn primary" data-act="dragonOn" style="margin-top:8px">Принять облик</button>') +
    "</div>" +
    '<div class="card"><div class="reshead"><b>Параметры</b><span class="muted">' +
      esc(D.dragon.size) + " · КД " + D.dragon.ac + "</span></div>" +
      '<div class="abilgrid smallgrid">' + D.dragon.abilities.map(function (a) {
        return '<div class="abil"><div class="an">' + a.name + '</div><div class="as">' + a.score +
          '</div><div class="am">' + fmt(mod(a.score)) + "</div></div>";
      }).join("") + "</div>" +
      '<div class="hint">' + esc(D.dragon.speed) + "</div>" +
      '<div class="hint">' + esc(D.dragon.senses) + "</div>" +
    "</div>" +
    '<div class="card"><b>Атаки</b>' + D.dragon.attacks.map(function (a) {
      return '<div class="atk"><div class="atkhead"><b>' + esc(a.name) + '</b><span class="muted">' +
        fmt(a.hit) + " / " + a.dmg.replace("d", "к") + " " + esc(a.type) + "</span></div>" +
        '<div class="btnrow">' +
          '<button class="btn small" data-act="atkHit" data-hit="' + a.hit + '" data-name="' +
            esc(a.name) + '">Атака</button>' +
          '<button class="btn small" data-act="atkDmg" data-dmg="' + a.dmg + '" data-type="' +
            esc(a.type) + '" data-name="' + esc(a.name) + '">Урон</button>' +
        "</div><div class=\"hint\">" + esc(a.note) + "</div></div>";
    }).join("") + "</div>" +
    '<div class="card"><div class="reshead"><b>Дыхание</b><span class="tag ' +
      (S.dragon.active ? (S.dragonBreath.ready ? "ready" : "cooling") : "") + '">' +
      (S.dragon.active ? (S.dragonBreath.ready ? "готово" : "перезарядка") : "только в облике") +
      "</span></div>" +
      '<div class="hint">Перезарядка ' + esc(D.dragon.breath.recharge) +
        ': в начале каждого хода бросайте к6; 5–6 — дыхание восстановлено.</div>' +
      D.dragon.breath.options.map(function (o) {
        const disabled = !S.dragon.active || !S.dragonBreath.ready;
        return '<div class="breathopt"><div class="reshead"><b>' + esc(o.name) + "</b></div>" +
          '<div class="hint">' + esc(o.text) + "</div>" +
          '<div class="btnrow">' +
            '<button class="btn small" data-act="dragonBreath" data-kind="' + o.id + '"' +
              (disabled ? " disabled" : "") + ">Использовать</button>" +
            (o.dmg ? '<button class="btn small" data-act="atkDmg" data-dmg="' + o.dmg +
              '" data-type="' + esc(o.type) + '" data-name="Дыхание дракона — ' + esc(o.name) +
              '">Урон ' + o.dmg.replace("d", "к") + "</button>" : "") +
          "</div></div>";
      }).join("") +
      '<div class="btnrow"><button class="btn small" data-act="dragonRecharge"' +
        (S.dragon.active ? "" : " disabled") + ">Бросок перезарядки (к6)</button></div>" +
      (S.dragonBreath.last != null
        ? '<div class="hint">Последний бросок: ' + S.dragonBreath.last + "</div>"
        : "") +
    "</div>" +
    '<div class="card"><b>Драконьи заклинания</b><div class="hint">Каждое 1 / день, без материальных компонентов, Сл 13.</div>' +
      D.dragon.spells.map(function (sp) {
        const used = S.dspells[sp.id] || 0;
        return '<div class="resrow"><div><b>' + esc(sp.name) + '</b><div class="hint">' +
          esc(sp.text) + "</div></div>" +
          "<div>" + pipsHTML(used, 1, "dspell", 'data-id="' + sp.id + '"') +
          (sp.link ? ' <a class="linkbtn" href="' + esc(sp.link) + '" target="_blank" rel="noopener">↗</a>' : "") +
          "</div></div>";
      }).join("") +
    "</div>" +
    '<div class="card"><b>Гуманоидная форма</b>' + D.dragon.humanoid.map(function (h) {
      return '<div class="eqrow"><div><span class="eqname">' + esc(h.name) +
        '</span><div class="hint">' + esc(h.text) + "</div></div></div>";
    }).join("") + "</div>" +
    '<div class="card warn">' + esc(D.dragon.exit) + "</div>";
}

function dragonLongRest() {
  if (S.dragon.active) { toastSafe("Сначала вернись из драконьего облика"); return; }
  S.hp.current = S.hp.max;
  S.hp.temp = 0;
  S.hitDice.used = clamp(S.hitDice.used - Math.floor(D.combat.hitDice.total / 2), 0, D.combat.hitDice.total);
  S.death = { succ: 0, fail: 0 };
  D.spells.slots.forEach(function (sl) { S.slots[sl.level] = 0; });
  D.resources.forEach(function (r) {
    if (r.reset === "dawn") {
      const regained = randDie(3);
      S.res[r.id] = Math.max(0, (S.res[r.id] || 0) - regained);
      pushLog("Заряды клинка: восстановлено " + regained + " (1к3)");
    } else {
      S.res[r.id] = 0;
    }
  });
  D.dragon.spells.forEach(function (sp) { S.dspells[sp.id] = 0; });
  S.drake.hp = S.drake.max;
  S.concentration = "";
  S.exhaustion = Math.max(0, S.exhaustion - 1);
  S.dragonBreath = { ready: true, last: null };
  pushLog("Длинный отдых: хиты, ячейки и ресурсы восстановлены");
  commit();
  toastSafe("Длинный отдых завершён");
}

function dragonOn() {
  if (S.dragon.active) return;
  const r = resById("dragonForm");
  if (resAvail(r) <= 0) { toastSafe("Драконий облик уже использован"); return; }
  if (S.hp.current <= 0) { toastSafe("Персонаж без сознания"); return; }
  S.dragon.active = true;
  S.dragon.max = S.hp.current * D.dragon.coefficient;
  S.dragon.hp = S.dragon.max;
  S.dragonBreath = { ready: true, last: null };
  S.res.dragonForm = (S.res.dragonForm || 0) + 1;
  pushLog("Принят облик молодого серебряного дракона: " + S.dragon.max + " хитов");
  commit();
  toastSafe("Драконий облик активен");
}

function dragonOff() {
  if (!S.dragon.active) return;
  const formHp = S.dragon.hp;
  S.dragon.active = false;
  S.hp.current = formHp <= 0 ? 0 : Math.max(1, Math.floor(formHp / D.dragon.coefficient));
  S.exhaustion = clamp(S.exhaustion + 1, 0, 6);
  S.dragon.hp = 0;
  S.dragon.max = 0;
  pushLog(formHp <= 0
    ? "Форма пала: возврат с 0 хитов"
    : "Возврат из облика: " + S.hp.current + " хитов, истощение +1");
  commit();
  toastSafe(formHp <= 0 ? "Форма пала: нужны спасброски от смерти" : "Возврат в гуманоидный облик");
}

function dragonHealWithSword(formula) {
  if (S.dragon.active) { toastSafe("В драконьем облике клинок недоступен"); return; }
  if (S.hp.current >= S.hp.max) { toastSafe("Хиты уже полны"); return; }
  const r = resById("crystalCharges");
  if (resAvail(r) <= 0) { toastSafe("Заряды клинка закончились"); return; }
  const roll = rollFormula(formula) || { total: randDie(8), detail: "1к8" };
  S.res.crystalCharges = (S.res.crystalCharges || 0) + 1;
  S.hp.current = clamp(S.hp.current + roll.total, 0, S.hp.max);
  const left = resMax(r) - (S.res.crystalCharges || 0);
  pushLog("Хрустальный клинок: лечение " + roll.total + " (" + roll.detail + "), зарядов осталось " + left + "/" + resMax(r));
  commit();
  toastSafe("Восстановлено " + roll.total + " хитов");
}

function dragonHandleAction(act, b) {
  if (act === "swordHeal") {
    dragonHealWithSword(b.dataset.dmg || "1d8");
    return true;
  }
  if (act === "drakeElement") {
    const el = (D.drake.elements || []).filter(function (e) { return e.id === b.dataset.id; })[0];
    if (!el || !S.drake || S.drake.element === el.id) return true;
    S.drake.element = el.id;
    pushLog("Стихия Фроствинга: " + el.name);
    commit();
    toastSafe("Стихия Фроствинга: " + el.name);
    return true;
  }
  if (act === "drakeHp") {
    S.drake.hp = clamp(S.drake.hp + int(b.dataset.d, 0), 0, S.drake.max);
    commit();
    return true;
  }
  if (act === "drakeReset") {
    S.drake.hp = S.drake.max;
    commit();
    toastSafe("Хиты Фроствинга восстановлены");
    return true;
  }
  if (act === "dragonHp") {
    S.dragon.hp = clamp(S.dragon.hp + int(b.dataset.d, 0), 0, S.dragon.max);
    commit();
    return true;
  }
  if (act === "dragonOn") { dragonOn(); return true; }
  if (act === "dragonOff") { dragonOff(); return true; }
  if (act === "dragonBreath") {
    if (!S.dragon.active) { toastSafe("Только в драконьем облике"); return true; }
    if (!S.dragonBreath.ready) { toastSafe("Дыхание на перезарядке"); return true; }
    const opt = D.dragon.breath.options.filter(function (o) { return o.id === b.dataset.kind; })[0];
    if (!opt) return true;
    S.dragonBreath.ready = false;
    pushLog("Дыхание дракона: " + opt.name + " (Сл " + D.dragon.breath.dc + ")");
    commit();
    toastSafe("Дыхание использовано: " + opt.name);
    return true;
  }
  if (act === "dragonRecharge") {
    if (!S.dragon.active) { toastSafe("Только в драконьем облике"); return true; }
    const roll = randDie(6);
    const ok = roll >= 5;
    S.dragonBreath.ready = ok;
    S.dragonBreath.last = roll;
    pushLog("Перезарядка дыхания: к6 = " + roll + (ok ? " — готово" : " — на перезарядке"));
    commit();
    toastSafe("к6 = " + roll + (ok ? " — дыхание готово" : " — не восстановилось"));
    return true;
  }
  if (act === "dspell") {
    const id = b.dataset.id;
    const was = S.dspells[id] || 0;
    S.dspells[id] = was ? 0 : 1;
    if (!was) {
      const sp = D.dragon.spells.filter(function (x) { return x.id === id; })[0];
      if (sp) pushLog("Драконье заклинание: " + sp.name);
    }
    commit();
    return true;
  }
  return false;
}

function dragonHandleFieldChange(f, el) {
  if (f === "drakeHp") {
    S.drake.hp = clamp(int(el.value, 0), 0, S.drake.max);
    return true;
  }
  if (f === "dragonHp") {
    S.dragon.hp = clamp(int(el.value, 0), 0, S.dragon.max);
    return true;
  }
  return false;
}
