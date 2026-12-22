/* Фича профиля «Эланор»: кровь, кормление, торпор, солнце и личность. */

function bloodInitSheetState(s) {
  s.torpor = false;
  s.sun = false;
  s.mageArmor = false;
  s.baneFeed = false;
  s.hunterGaze = false;
  s.gazeHunger = false;
}

function bloodNormalizeSheet(raw, s) {
  s.torpor = !!raw.torpor;
  s.sun = !!raw.sun;
  s.mageArmor = !!raw.mageArmor;
  s.baneFeed = !!raw.baneFeed;
  s.hunterGaze = !!raw.hunterGaze;
  s.gazeHunger = !!raw.gazeHunger;
}

function bloodVoiceBlockHTML() {
  const voice = D.bloodVoice;
  if (!voice) return "";
  const resCard = function (r) {
    if (!r) return "";
    return '<div class="reshead" style="margin-top:8px"><b>' + esc(r.name) + '</b><span class="muted">' +
      resAvail(r) + "/" + resMax(r) + "</span></div>" +
      pipsHTML(S.res[r.id] || 0, resMax(r), "res", 'data-id="' + r.id + '"') +
      '<div class="hint">' + esc(r.hint) + "</div>";
  };
  return '<h2 class="srcgroup">' + esc(voice.title) + '</h2>' +
    '<div class="card">' +
      '<div class="hint" style="margin-bottom:6px">' + esc(voice.subtitle) + "</div>" +
      voice.parts.map(function (p) {
        return '<div class="subspell"><div class="spellhead"><b>' + esc(p.name) + "</b></div>" +
          '<div class="spelltext">' + esc(p.text) + "</div></div>";
      }).join("") +
      (voice.note ? '<div class="hint" style="margin-top:8px">' + esc(voice.note) + "</div>" : "") +
    "</div>" +
    '<div class="card">' +
      '<div class="eqtitle">Использования</div>' +
      resCard(resById("bloodvoice")) +
      resCard(resById("commandFlesh")) +
    "</div>" +
    '<div class="card">' +
      '<div class="reshead"><b>Взгляд хищника</b><span class="tag' + (S.hunterGaze ? " cooling" : "") + '">' +
        (S.hunterGaze ? "Зверь активен" : "выкл") + "</span></div>" +
      '<div class="inline">' +
        '<label class="chipbtn' + (S.hunterGaze ? " on" : "") + '" style="cursor:pointer"' +
          ' data-act="hunterGaze">Зверь активен — помеха на спасброски</label>' +
      "</div>" +
      '<div class="hint">Пока действует «Зверь», спасброски от «Приказа», «Очарования личности» и «Очарования монстра» совершаются с помехой.</div>' +
      '<div class="btnrow">' +
        '<button class="btn small" data-act="gazeFail">Цель преуспела — Голод</button>' +
        (S.gazeHunger
          ? '<button class="btn small" data-act="gazeMinute">Прошла минута</button>' +
            '<button class="btn small primary" data-act="gazeBlood">Погасить за 1 🩸</button>'
          : "") +
      "</div>" +
      (S.gazeHunger
        ? '<div class="hint" style="color:var(--gold)">Голод от «Взгляда хищника»: длится 1 минуту или до успешного Кормления; 1 пункт крови гасит сразу.</div>'
        : "") +
    "</div>";
}

function renderBlood() {
  const el = document.getElementById("bloodMain");
  if (!el) return;
  const blood = resById("blood");
  const dice = S.baneFeed ? Math.max(1, Math.floor(D.feed.dice / 2)) : D.feed.dice;
  const voice = D.bloodVoice || null;

  el.innerHTML =
    '<div class="card hero"><div class="dragonmark">🩸</div><div class="hero-body">' +
      '<div class="hero-name">Кровь и Голод</div>' +
      '<div class="hero-title">Сородич · Вентру</div>' +
      '<div class="hero-meta"><span>Пункты крови не восстанавливаются на отдыхе</span>' +
      '<span>Кости кормления — пул к6 урона, не ресурс</span></div>' +
    "</div></div>" +

    '<div class="card">' +
      '<div class="reshead"><b>Пункты крови</b><span class="muted">' +
        resAvail(blood) + "/" + resMax(blood) + "</span></div>" +
      pipsHTML(S.res.blood || 0, resMax(blood), "res", 'data-id="blood"') +
      '<div class="btnrow">' +
        '<button class="btn small" data-act="bloodGain">＋ пункт крови</button>' +
        '<button class="btn small" data-act="bloodSpend">− пункт крови</button>' +
      "</div>" +
      '<div class="hint">' + esc(blood.hint) + "</div>" +
    "</div>" +

    '<div class="card">' +
      '<div class="reshead"><b>Кормление</b><span class="muted">' + dice + 'к6 + 2</span></div>' +
      '<div class="btnrow">' +
        '<button class="btn primary" data-act="feed">Кормление · ' + dice + 'к6 + 2</button>' +
      "</div>" +
      '<div class="inline" style="margin-top:8px">' +
        '<label class="chipbtn' + (S.baneFeed ? " on" : "") + '" style="cursor:pointer"' +
          ' data-act="baneFeed">Проклятие Вентру: не «согласный» — ' +
          Math.max(1, Math.floor(D.feed.dice / 2)) + 'к6</label>' +
      "</div>" +
      (voice
        ? '<div class="hint" style="margin-top:10px">Сладость согласия: очарованная или добровольно согласная цель тратит Кость Хитов — бросьте её:</div>' +
          '<div class="btnrow">' +
            [6, 8, 10, 12].map(function (d) {
              return '<button class="btn small" data-act="sweetFeed" data-die="' + d + '">Кость Хитов к' + d + "</button>";
            }).join("") +
          "</div>" +
          '<div class="hint">5–6 на кости → +2 пункта крови, иначе +1 (не больше, чем существо может дать). Очарование не оканчивается.</div>'
        : "") +
      '<div class="hint">Кости кормления — пул к6 урона Кормления, а не запас использований: доступны при каждом кормлении, но не больше максимума уровня (' +
        D.feed.dice + 'к6). Среднее существо даёт до 3 пунктов крови.</div>' +
    "</div>" +

    '<div class="card">' +
      '<div class="reshead"><b>Торпор</b><span class="tag ' + (S.torpor ? "cooling" : "") + '">' +
        (S.torpor ? "активен" : "нет") + "</span></div>" +
      '<div class="hint">При 6 степенях истощения вы не умираете: 1 ХП, Бессознательный, пока не потратите пункт крови.</div>' +
      '<div class="btnrow">' +
        '<button class="btn small" data-act="torpor">' + (S.torpor ? "Выйти из торпора" : "Войти в торпор") + "</button>" +
      "</div>" +
    "</div>" +

    bloodVoiceBlockHTML() +

    '<h2 class="srcgroup">Слабости</h2>' +
    '<div class="card">' +
      '<div class="chips">' +
        '<button class="chipbtn' + (S.sun ? " on" : "") + '" data-act="sun">Слабость к солнцу</button>' +
        '<span class="chip vuln">Уязвимость: огонь</span>' +
        '<span class="chip vuln">Уязвимость: излучение</span>' +
        '<span class="chip">Кровоядность: 1 кровь в день</span>' +
        '<span class="chip">Кол в сердце</span>' +
        '<span class="chip">Нежить: не стареет</span>' +
      "</div>" +
      '<div class="hint">На солнечном свету — помеха на все Тесты к20. Ежедневно тратится 1 пункт крови (Средний размер).</div>' +
    "</div>" +

    '<h2 class="srcgroup">Фамильяр</h2>' +
    '<div class="card">' +
      '<div class="spellhead"><b>' + esc(D.familiar.name) + '</b><span class="tag">' + esc(D.familiar.type) + "</span></div>" +
      '<div class="hero-meta"><span>' + esc(D.familiar.size) + " · " + esc(D.familiar.speed) + "</span>" +
      "<span>" + esc(D.familiar.senses) + "</span></div>" +
      '<div class="spelltext">' + esc(D.familiar.text) + "</div>" +
      '<div class="hint">' + esc(D.familiar.mechanics) + "</div>" +
    "</div>" +
    '<div class="card warn">' + esc(D.familiar.hook) + "</div>";
}

function renderPersonality() {
  const el = document.getElementById("sheetPersonality");
  if (!el) return;
  const p = D.personality;
  if (!p) { el.innerHTML = ""; return; }
  const line = function (label, text) {
    return '<div class="perline"><div class="perlabel">' + label + '</div>' +
      '<div class="pertext">' + esc(text) + "</div></div>";
  };
  el.innerHTML = '<div class="card">' +
    '<div class="eqtitle">Личность</div>' +
    line("Манера", p.traits) +
    line("Идеал", p.ideals) +
    line("Привязанность", p.bonds) +
    line("Слабость", p.flaws) +
    '<div class="hint" style="margin-top:8px">' + esc(p.appearance) + "</div>" +
  "</div>";
}

function spendBlood(n) {
  const blood = resById("blood");
  if (resAvail(blood) < n) { toastSafe("Не хватает пунктов крови"); return false; }
  S.res.blood = (S.res.blood || 0) + n;
  return true;
}

function gainBlood(n) {
  const blood = resById("blood");
  S.res.blood = clamp((S.res.blood || 0) - n, 0, resMax(blood));
}

function feedRoll() {
  const dice = S.baneFeed ? Math.max(1, Math.floor(D.feed.dice / 2)) : D.feed.dice;
  const rolls = [];
  for (let i = 0; i < dice; i++) rolls.push(randDie(6));
  const total = rolls.reduce(function (a, b) { return a + b; }, 0) + mod(scoreOf("con"));
  const six = rolls.indexOf(6) >= 0;
  if (six) gainBlood(1);
  pushLog("Кормление: " + dice + "к6 [" + rolls.join(", ") + "] " + fmt(mod(scoreOf("con"))) +
    " = " + total + " некротического; максимум хитов цели −" + total +
    (six ? " · 6 на кости: +1 кровь" : ""));
  commit();
  toastSafe("Кормление: " + total + (six ? " · +1 кровь" : ""));
}

function sweetFeed(die) {
  const sides = die || 6;
  const r = randDie(sides);
  const gain = r >= 5 ? 2 : 1;
  gainBlood(gain);
  pushLog("Сладость согласия: Кость Хитов к" + sides + " = " + r + " → +" + gain +
    " крови; очарование не оканчивается");
  commit();
  toastSafe("Сладость согласия: +" + gain + (gain === 1 ? " пункт крови" : " пункта крови"));
}

function bloodHeal(formula) {
  if (!spendBlood(1)) return;
  const r = rollFormula(formula || "1d10+3");
  S.hp.current = clamp(S.hp.current + r.total, 0, S.hp.max);
  pushLog("Сила крови: −1 пункт, лечение " + r.detail + " = " + r.total);
  commit();
  toastSafe("Восстановлено " + r.total + " хитов");
}

function bloodHandleAction(act, b) {
  if (act === "bloodHeal") { bloodHeal(b.dataset.heal); return true; }
  if (act === "bloodGain") { gainBlood(1); commit(); toastSafe("＋1 пункт крови"); return true; }
  if (act === "bloodSpend") { if (spendBlood(1)) { commit(); toastSafe("−1 пункт крови"); } return true; }
  if (act === "feed") { feedRoll(); return true; }
  if (act === "baneFeed") { S.baneFeed = !S.baneFeed; commit(); return true; }
  if (act === "sweetFeed") { sweetFeed(int(b.dataset.die, 6)); return true; }
  if (act === "hunterGaze") {
    S.hunterGaze = !S.hunterGaze;
    if (!S.hunterGaze) S.gazeHunger = false;
    commit();
    toastSafe(S.hunterGaze ? "Взгляд хищника: помеха на спасброски от Приказа и Очарований" : "Взгляд хищника выключен");
    return true;
  }
  if (act === "gazeFail") {
    S.gazeHunger = true;
    pushLog("Взгляд хищника: цель преуспела — Голод");
    commit();
    toastSafe("Голод: 1 минута или Кормление; 1 🩸 гасит сразу");
    return true;
  }
  if (act === "gazeMinute") {
    S.gazeHunger = false;
    pushLog("Голод от «Взгляда хищника» прошёл (минута)");
    commit();
    return true;
  }
  if (act === "gazeBlood") {
    if (spendBlood(1)) {
      S.gazeHunger = false;
      pushLog("Голод от «Взгляда хищника» погашен за 1 пункт крови");
      commit();
      toastSafe("Голод погашен: −1 пункт крови");
    } else {
      toastSafe("Нет пунктов крови");
    }
    return true;
  }
  if (act === "sun") {
    S.sun = !S.sun;
    renderSheet();
    commit();
    toastSafe(S.sun ? "На солнце: помеха на к20" : "Тень: обычные броски");
    return true;
  }
  if (act === "mageArmor") { S.mageArmor = !S.mageArmor; commit(); return true; }
  if (act === "torpor") {
    S.torpor = !S.torpor;
    if (S.torpor) {
      S.hp.current = Math.min(S.hp.current, 1);
      pushLog("Торпор: 1 ХП, Бессознательный");
    } else if (spendBlood(1)) {
      pushLog("Выход из торпора: −1 пункт крови");
    } else {
      S.torpor = true;
      toastSafe("Для выхода нужен пункт крови");
    }
    commit();
    return true;
  }
  if (act === "torporOff") {
    if (spendBlood(1)) {
      S.torpor = false;
      pushLog("Выход из торпора: −1 пункт крови");
      commit();
    } else {
      toastSafe("Нет пунктов крови");
    }
    return true;
  }
  return false;
}
