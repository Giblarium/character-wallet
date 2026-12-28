/* Фича профиля «Меррик»: вкладка «Псионика».
   Содержимое берётся из D.psionics (sheet-data.js), чтобы новые силы
   добавлялись данными без правок ядра. */

function psionicsInitSheetState(s) {
  s.psionics = { preciseAim: false, notes: "" };
}

function psionicsNormalizeSheet(raw, s) {
  const src = raw && raw.psionics && typeof raw.psionics === "object" ? raw.psionics : {};
  s.psionics = {
    preciseAim: !!src.preciseAim,
    notes: typeof src.notes === "string" ? src.notes : ""
  };
}

function psionicsResourceCardHTML(r, withRolls) {
  if (!r) return "";
  const max = resMax(r);
  const ps = D.psionics || {};
  let h = '<div class="card">' +
    '<div class="reshead"><b>' + esc(r.name) + '</b><span class="muted">' +
      resAvail(r) + "/" + max + "</span></div>" +
    pipsHTML(S.res[r.id] || 0, max, "res", 'data-id="' + esc(r.id) + '"') +
    '<div class="hint">' + esc(r.hint || "") + "</div>";
  if (withRolls) {
    const buttons = (ps.rollButtons || []).map(function (b) {
      return '<button class="btn small" data-act="psionicsRoll" data-formula="' +
        esc(b.formula || "1d6") + '" data-label="' + esc(b.label || "Бросок") + '">' +
        esc(b.label || "Бросок") + "</button>";
    }).join("");
    if (buttons) h += '<div class="btnrow">' + buttons + "</div>";
  }
  return h + "</div>";
}

function psionicsActionButtonHTML(ability, action) {
  const on = action.kind === "toggle" && S.psionics && !!S.psionics[action.field];
  return '<button class="btn small' + (on ? " primary" : "") +
    '" data-act="psionicsAction" data-id="' + esc(ability.id) +
    '" data-action="' + esc(action.id) + '">' + esc(action.label || action.id) +
    (on ? " · активно" : "") + "</button>";
}

function renderPsionics() {
  const el = document.getElementById("psionicsMain");
  if (!el) return;
  const ps = D.psionics;
  if (!ps) {
    el.innerHTML = '<div class="card"><div class="hint">Данные псионики не загружены.</div></div>';
    return;
  }
  const hero = ps.hero || {};
  let h = '<div class="card hero"><div class="dragonmark">' + esc(hero.icon || "🧠") + "</div>" +
    '<div class="hero-body">' +
      '<div class="hero-name">' + esc(hero.title || ps.title || "Псионика") + "</div>" +
      '<div class="hero-title">' + esc(hero.subtitle || ps.subtitle || "") + "</div>" +
      (hero.meta && hero.meta.length
        ? '<div class="hero-meta">' + hero.meta.map(function (line) {
            return "<span>" + esc(line) + "</span>";
          }).join("") + "</div>"
        : "") +
    "</div></div>";

  const resIds = Array.isArray(ps.resources) && ps.resources.length
    ? ps.resources
    : [ps.resourceId || "psi"];
  resIds.forEach(function (id, idx) {
    h += psionicsResourceCardHTML(resById(id), idx === 0);
  });

  if (ps.abilitiesHeading) h += '<h2 class="srcgroup">' + esc(ps.abilitiesHeading) + "</h2>";
  h += (ps.abilities || []).map(function (ab) {
    const actions = (ab.actions || []).map(function (ac) {
      return psionicsActionButtonHTML(ab, ac);
    }).join("");
    return '<div class="card">' +
      '<div class="spellhead"><b>' + esc(ab.name) + '</b><span class="tag">' +
        esc(ab.tag || "") + "</span></div>" +
      '<div class="spelltext">' + esc(ab.text || "") + "</div>" +
      (ab.hint ? '<div class="hint">' + esc(ab.hint) + "</div>" : "") +
      (actions ? '<div class="btnrow">' + actions + "</div>" : "") +
    "</div>";
  }).join("");

  if (ps.notesLabel) {
    h += '<div class="card"><div class="field" style="margin-bottom:0"><label>' +
      esc(ps.notesLabel) + '</label>' +
      '<textarea data-sfield="psionicsNotes" rows="2" placeholder="' +
      esc(ps.notesPlaceholder || "") + '">' +
      esc(S.psionics && S.psionics.notes ? S.psionics.notes : "") + "</textarea></div></div>";
  }
  el.innerHTML = h;
}

function psionicsFindAction(id, actionId) {
  const list = (D.psionics && D.psionics.abilities) || [];
  const ability = list.filter(function (x) { return x.id === id; })[0];
  if (!ability) return null;
  const action = (ability.actions || []).filter(function (x) { return x.id === actionId; })[0];
  return action ? { ability: ability, action: action } : null;
}

function psionicsSpendResource(id) {
  const r = resById(id);
  if (!r || resAvail(r) <= 0) return false;
  S.res[r.id] = (S.res[r.id] || 0) + 1;
  return true;
}

function psionicsHandleAction(act, b) {
  if (act === "psionicsRoll") {
    const formula = b.dataset.formula || "1d6";
    const label = b.dataset.label || "Бросок псионики";
    const r = rollFormula(formula);
    if (!r) { toastSafe("Не удалось разобрать формулу"); return true; }
    const msg = label + " — " + r.detail + " = " + r.total;
    pushLog(msg);
    toastSafe(msg);
    commit();
    return true;
  }
  if (act !== "psionicsAction") return false;
  const found = psionicsFindAction(b.dataset.id, b.dataset.action);
  if (!found) return true;
  const ac = found.action;
  if (!S.psionics) S.psionics = { preciseAim: false, notes: "" };
  if (ac.kind === "toggle") {
    S.psionics[ac.field] = !S.psionics[ac.field];
    const on = !!S.psionics[ac.field];
    pushLog(found.ability.name + ": " + (on ? "активно" : "снято"));
    commit();
    toastSafe(found.ability.name + (on ? ": активно" : ": снято"));
    return true;
  }
  const formula = ac.formula || "1d6";
  let freeUsed = false;
  if (ac.freeResource) {
    const fr = resById(ac.freeResource);
    if (fr && resAvail(fr) > 0) {
      S.res[fr.id] = (S.res[fr.id] || 0) + 1;
      freeUsed = true;
    }
  }
  if (!freeUsed && ac.costResource) {
    if (!psionicsSpendResource(ac.costResource)) {
      toastSafe("Нет доступных Костей пси-энергии");
      return true;
    }
  }
  const r = rollFormula(formula);
  if (!r) { toastSafe("Не удалось разобрать формулу"); return true; }
  let msg = found.ability.name + ": " + r.detail + " = " + r.total;
  if (ac.suffix) msg += " " + ac.suffix;
  if (freeUsed) msg += " · без траты Кости (первое после долгого отдыха)";
  else if (ac.costResource) msg += " · потрачена Кость пси-энергии";
  pushLog(msg);
  commit();
  toastSafe(msg);
  return true;
}

function psionicsHandleFieldChange(f, el) {
  if (f !== "psionicsNotes") return false;
  if (!S.psionics) S.psionics = { preciseAim: false, notes: "" };
  S.psionics.notes = el.value;
  return true;
}
