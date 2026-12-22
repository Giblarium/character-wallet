/* Фича профиля «Аргентос»: ЛК — топливо Фроствинга. */

function renderLkInputHTML(w) {
  return `
      <div class="inline">
        <span>ЛК:</span>
        <input inputmode="numeric" data-w="${w.id}" data-c="lk" value="${num(w.lk) ? esc(w.lk) : ""}" placeholder="0" style="max-width:90px">
      </div>`;
}

function updateLK() {
  const s = num(state.lk.stock), kp = num(state.lk.kp);
  const spent = kp * P.lkPerKp, rest = s - spent;
  const el = document.getElementById("lk-calc");
  el.innerHTML = `Израсходовано: <b>${fmt(spent)} ЛК</b> (${fmt(kp)} × ${P.lkPerKp}) &nbsp;·&nbsp; Остаток: <b style="color:${rest < 0 ? "var(--bad)" : "var(--good)"}">${fmt(rest)} ЛК</b>`;
}

function renderLKFields() {
  document.querySelectorAll("[data-lk]").forEach(inp => {
    const f = inp.dataset.lk;
    inp.value = (f === "stock" || f === "kp") ? (num(state.lk[f]) ? state.lk[f] : "") : (state.lk[f] || "");
  });
  updateLK();
}
