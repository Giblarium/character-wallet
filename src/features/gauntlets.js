/* Фича профиля «Эланор»: перчатки силы Огра.
   Пока надеты, Сила равна 19, если она уже не выше. */

const GAUNTLETS_STR = 19;

function gauntletsActive() {
  return !!(W && W.gauntlets);
}

function gauntletsScore(key, base) {
  if (!gauntletsActive() || key !== "str") return base;
  return Math.max(base, GAUNTLETS_STR);
}

function gauntletsToggleHTML() {
  const on = gauntletsActive();
  const base = byKey.str ? byKey.str.score : 10;
  const effective = scoreOf("str");
  return '<div class="card">' +
    '<div class="reshead"><b>Перчатки силы Огра</b><span class="tag ' + (on ? "ready" : "cooling") + '">' +
      (on ? "надеты" : "сняты") + "</span></div>" +
    '<div class="hint">Пока перчатки надеты, Сила равна 19, если она уже не выше. Требуют настройки.</div>' +
    '<div class="btnrow"><button class="btn small' + (on ? " primary" : "") +
      '" data-act="gauntlets">' + (on ? "Снять перчатки" : "Надеть перчатки") + "</button></div>" +
    (on && base < GAUNTLETS_STR
      ? '<div class="hint" style="color:var(--gold)">Сила: ' + base + " → " + effective + "</div>"
      : "") +
  "</div>";
}

function gauntletsHandleAction(act, b) {
  if (act !== "gauntlets") return false;
  W.gauntlets = !W.gauntlets;
  save();
  renderAll();
  if (window.WalletApp && typeof window.WalletApp.refreshWeight === "function") {
    window.WalletApp.refreshWeight();
  }
  toastSafe(W.gauntlets ? "Перчатки силы Огра надеты: Сила 19" : "Перчатки силы Огра сняты");
  return true;
}
