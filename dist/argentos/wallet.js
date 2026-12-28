/* Кошелёк, ценности, магические предметы и журнал операций.
   Общее ядро для профилей; особенности профиля подключаются сборкой. */
(function () {
  "use strict";

  const P = window.APP_PROFILE;
  if (!P) return;

  const KEY = P.walletKey;
  const COINS = [["mm", "мм"], ["sm", "см"], ["zm", "зм"]];
  const STATE_VERSION = P.walletVersion;
  const WALLET_SEED = P.walletSeed;
  const ITEMS_GLOBAL = P.walletItemsGlobal;
  const CATALOG = P.walletCatalog;

/* --- features/lk.js --- */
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

/* --- features/legacy-wallet.js --- */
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


function seedWallet(w){
  const coins = w && w.coins && typeof w.coins === "object" ? w.coins : {};
  const out = {
    id:w.id,name:w.name,role:w.role,
    coins:{mm:coins.mm || 0,sm:coins.sm || 0,zm:coins.zm || 0}
  };
  if (P.features.lk) out.lk = 0;
  return out;
}
function def(){
  const out = {
    version:STATE_VERSION,
    wallets:WALLET_SEED.map(seedWallet),
    items:[],treasures:[],magic:[],journal:[]
  };
  if (P.features.lk) out.lk = {stock:0,kp:0,holder:"",note:""};
  return out;
}
function normItem(n){
  return String(n||"").trim().toLowerCase().replace(/ё/g,"е")
    .replace(/[–—-]/g,"-").replace(/\s+/g," ");
}
function currentLevelData(){
  const root = window[P.dataGlobal] || {};
  if(!root.levels) return root;
  if(P.features.activeLevelInventory){
    const active = window.SheetApp&&window.SheetApp.getStore ? String(window.SheetApp.getStore().activeLevel) : String(root.current);
    return root.levels[active] || root.levels[String(root.current)] || {};
  }
  return root.levels[String(root.current)] || {};
}
function inventorySeed(){
  const level = currentLevelData();
  const seed=(level&&level.inventorySeed)||{items:[],magic:[],treasures:[]};
  return {
    items:(seed.items||[]).map(x=>Object.assign({},x)),
    magic:(seed.magic||[]).map(x=>Object.assign({},x)),
    treasures:(seed.treasures||[]).map(x=>Object.assign({},x))
  };
}
function normalizeWeight(r, field){
  const text=String(r[field]||"");
  if(r.weight==null||r.weight===""){
    const m=text.match(/(\d+(?:[.,]\d+)?)\s*фнт/i);
    if(m){
      r.weight=parseFloat(m[1].replace(",","."));
      r[field]=text.replace(/\s*·?\s*\d+(?:[.,]\d+)?\s*фнт/i,"").replace(/\s*·\s*$/,"").trim();
    }else{
      r.weight=0;
    }
  }else{
    r.weight=Math.max(0,num(r.weight));
  }
  r.qty=(r.qty==null||r.qty==="")?1:Math.max(0,num(r.qty));
}
function normalize(s){
  const d=def();
  if(P.features.legacyWallet){
    if(P.features.lk) s.lk=Object.assign({},d.lk,s.lk||{});
    legacyNormalizeWallet(s);
  }else{
    s.wallets=Array.isArray(s.wallets)&&s.wallets.length?s.wallets:WALLET_SEED.map(seedWallet);
    s.items=Array.isArray(s.items)?s.items:[];
    s.treasures=Array.isArray(s.treasures)?s.treasures:[];
    s.magic=Array.isArray(s.magic)?s.magic:[];
    s.journal=Array.isArray(s.journal)?s.journal:[];
  }
  s.items.forEach(r=>normalizeWeight(r,"note"));
  s.magic.forEach(r=>normalizeWeight(r,"effect"));
  s.wallets.forEach(w=>{
    w.coins=Object.assign({mm:0,sm:0,zm:0},w.coins||{});
    if(P.features.lk){
      if(w.lk==null)w.lk=0;
      delete w.note;
    }
  });
  s.version=STATE_VERSION;
  return s;
}
let state=load();
save();
function load(){
  try{
    const r=localStorage.getItem(KEY);
    if(r){
      const parsed=JSON.parse(r);
      if(P.features.legacyWallet){
        if(!parsed.version||parsed.version<3){
          try{ if(!localStorage.getItem(P.id+"-wallet-pre-v3-backup")) localStorage.setItem(P.id+"-wallet-pre-v3-backup",r); }catch(e){}
        }
        if(!parsed.version||parsed.version<4){
          try{ if(!localStorage.getItem(P.id+"-wallet-pre-v4-backup")) localStorage.setItem(P.id+"-wallet-pre-v4-backup",r); }catch(e){}
        }
      }
      return normalize(parsed);
    }
  }catch(e){}
  const s=def();
  const seed=inventorySeed();
  s.items=seed.items;s.magic=seed.magic;s.treasures=seed.treasures;
  return s;
}
function save(){
  try{
    localStorage.setItem(KEY,JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(P.walletEvent));
  }catch(e){}
}
function num(v){const n=parseFloat(String(v).replace(",","."));return isFinite(n)?n:0;}
function zmOf(c){return num(c.mm)/100+num(c.sm)/10+num(c.zm);}
function fmt(n){return (Math.round(n*100)/100).toLocaleString("ru-RU");}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));}

function renderWallets(){
  const box=document.getElementById("wallets");
  box.innerHTML=state.wallets.map(w=>`
    <div class="card" data-wid="${w.id}">
      <div class="top">
        <div>
          <div class="name">${esc(w.name)}</div>
          <div class="role">${esc(w.role)}</div>
        </div>
        <div class="total" data-total="${w.id}">≈ ${fmt(zmOf(w.coins))} зм</div>
      </div>
      <div class="coins">
        ${COINS.map(([k,lab])=>`<div><label>${lab}</label><input inputmode="numeric" data-w="${w.id}" data-c="${k}" value="${num(w.coins[k])?esc(w.coins[k]):""}" placeholder="0"></div>`).join("")}
      </div>${P.features.lk?renderLkInputHTML(w):""}
    </div>`).join("");
  updateGrand();
}
function updateWalletTotal(id){
  const w=state.wallets.find(x=>x.id===id);
  if(!w)return;
  const t=document.querySelector('[data-total="'+id+'"]');
  if(t)t.textContent="≈ "+fmt(zmOf(w.coins))+" зм";
  updateGrand();
}
function updateGrand(){
  const sum=state.wallets.reduce((a,w)=>a+zmOf(w.coins),0);
  document.getElementById("grand").textContent="≈ "+fmt(sum)+" зм";
}
function ownerSelect(table,idx,cur){
  const names=state.wallets.map(w=>w.name);
  if(cur&&names.indexOf(cur)<0)names.push(cur);
  return `<select data-tbl="${table}" data-idx="${idx}" data-f="owner">`
    +`<option value="">—</option>`
    +names.map(n=>`<option value="${esc(n)}"${n===cur?" selected":""}>${esc(n)}</option>`).join("")
    +`</select>`;
}
function autoGrow(el){if(!el)return;el.style.height="auto";el.style.height=Math.max(el.scrollHeight,33)+"px";}
function growAll(){document.querySelectorAll("textarea.grow").forEach(autoGrow);}
const DND_SU_ITEMS="https://dnd.su/items/";
const EQUIP_URL="https://next.dnd.su/equipment/";
function itemUrl(r){
  if(CATALOG==="magic"){
    if(!r)return DND_SU_ITEMS;
    const direct=String(r.url||"").trim();
    if(direct)return direct;
    const name=String(r.item||"").trim();
    const hit=name?ITEMS.find(x=>x.name===name):null;
    return hit&&hit.url?hit.url:DND_SU_ITEMS;
  }
  if(!r)return EQUIP_URL;
  const direct=String(r.url||"").trim();
  if(direct)return direct;
  return EQUIP_URL;
}
function rowsWeight(rows){
  return rows.reduce((a,r)=>a+num(r.weight)*(r.qty==null||r.qty===""?1:num(r.qty)),0);
}
function weightTotalRow(rows){
  return `<tr class="totrow"><td>Итого</td><td><b>${fmt(rowsWeight(rows))} фнт</b></td><td colspan="5"></td></tr>`;
}
function updateWeightTotals(name){
  const tf=document.querySelector("#"+name+" tfoot");
  if(tf) tf.innerHTML=weightTotalRow(state[name]);
}
function strengthScore(){
  if(window.SheetApp && typeof window.SheetApp.getAbilityScore==="function"){
    const effective=window.SheetApp.getAbilityScore("str");
    if(typeof effective==="number" && isFinite(effective)) return effective;
  }
  const level=currentLevelData();
  const a=((level&&level.abilities)||[]).find(x=>x.key==="str");
  return a?a.score:10;
}
function renderWeight(){
  const el=document.getElementById("weightSummary");
  if(!el)return;
  const total=rowsWeight(state.items)+rowsWeight(state.magic);
  const str=strengthScore();
  const cap=str*15;
  const pct=cap?Math.max(0,Math.min(100,Math.round(total/cap*100))):0;
  const byOwner={};
  state.items.concat(state.magic).forEach(r=>{
    const w=num(r.weight)*(r.qty==null||r.qty===""?1:num(r.qty));
    if(w>0){
      const o=r.owner||"Без владельца";
      byOwner[o]=(byOwner[o]||0)+w;
    }
  });
  const chips=Object.keys(byOwner).map(o=>`<span class="chip">${esc(o)}: ${fmt(byOwner[o])} фнт</span>`).join("");
  el.innerHTML=`<div class="card">
    <div class="reshead"><b>Вес имущества</b><span class="muted">${fmt(total)} / ${fmt(cap)} фнт</span></div>
    <div class="hpbar"><div style="width:${pct}%"></div></div>
    <div class="hint">Грузоподъёмность: Сила ${str} × 15. Ценности вес не добавляют.</div>
    ${total>cap?`<div class="hint" style="color:var(--bad)">Перегруз: превышена грузоподъёмность.</div>`:""}
    ${chips?`<div class="tags" style="margin-top:8px">${chips}</div>`:""}
  </div>`;
}
function renderTable(name){
  const rows=state[name];
  const tb=document.querySelector("#"+name+" tbody");
  const tf=document.querySelector("#"+name+" tfoot")||{innerHTML:""};
  if(name==="items"){
    tb.innerHTML=rows.map((r,i)=>`<tr>
      <td><input data-tbl="items" data-idx="${i}" data-f="item" value="${esc(r.item)}"></td>
      <td><input inputmode="decimal" data-tbl="items" data-idx="${i}" data-f="weight" value="${num(r.weight)?esc(r.weight):""}" placeholder="0" aria-label="Вес, фнт"></td>
      <td><input inputmode="numeric" data-tbl="items" data-idx="${i}" data-f="qty" value="${num(r.qty)?esc(r.qty):""}" placeholder="1" aria-label="Количество"></td>
      <td><input data-tbl="items" data-idx="${i}" data-f="note" value="${esc(r.note)}"></td>
      <td>${ownerSelect("items",i,r.owner)}</td>
      <td class="acts">${P.ui.itemsPick?`<button class="pickbtn" data-pick="items" data-idx="${i}" aria-label="${esc(P.ui.itemsPickAria)}" title="${esc(P.ui.itemsPickTitle)}">⌕</button>`:""}<a class="linkbtn" href="${esc(itemUrl(r))}" target="_blank" rel="noopener" aria-label="${esc(P.ui.itemLinkAria)}" title="${esc(P.ui.itemLinkTitle)}">↗</a></td>
      <td><button class="del" data-del="items" data-idx="${i}">×</button></td></tr>`).join("");
    tf.innerHTML=weightTotalRow(rows);
    renderWeight();
    return;
  }
  if(name==="treasures"){
    tb.innerHTML=rows.map((r,i)=>`<tr>
      <td><input data-tbl="treasures" data-idx="${i}" data-f="item" value="${esc(r.item)}"></td>
      <td><input inputmode="numeric" data-tbl="treasures" data-idx="${i}" data-f="value" value="${esc(r.value)}"></td>
      <td>${ownerSelect("treasures",i,r.owner)}</td>
      <td><button class="del" data-del="treasures" data-idx="${i}">×</button></td></tr>`).join("");
    const tot=rows.reduce((a,r)=>a+num(r.value),0);
    tf.innerHTML=`<tr class="totrow"><td>Итого</td><td><b>${fmt(tot)} зм</b></td><td></td><td></td></tr>`;
  }else if(name==="magic"){
    tb.innerHTML=rows.map((r,i)=>`<tr>
      <td><textarea class="grow" rows="1" data-tbl="magic" data-idx="${i}" data-f="item" placeholder="название">${esc(r.item)}</textarea></td>
      <td><input inputmode="decimal" data-tbl="magic" data-idx="${i}" data-f="weight" value="${num(r.weight)?esc(r.weight):""}" placeholder="0" aria-label="Вес, фнт"></td>
      <td><input inputmode="numeric" data-tbl="magic" data-idx="${i}" data-f="qty" value="${num(r.qty)?esc(r.qty):""}" placeholder="1" aria-label="Количество"></td>
      <td><input data-tbl="magic" data-idx="${i}" data-f="effect" value="${esc(r.effect)}"></td>
      <td>${ownerSelect("magic",i,r.owner)}</td>
      <td class="acts"><button class="pickbtn" data-pick="magic" data-idx="${i}" aria-label="${esc(P.ui.magicPickAria)}" title="${esc(P.ui.magicPickTitle)}">⌕</button><a class="linkbtn" href="${esc(itemUrl(r))}" target="_blank" rel="noopener" aria-label="${esc(P.ui.itemLinkAria)}" title="${esc(P.ui.itemLinkTitle)}">↗</a></td>
      <td><button class="del" data-del="magic" data-idx="${i}">×</button></td></tr>`).join("");
    tf.innerHTML=weightTotalRow(rows);
    growAll();
    renderWeight();
  }else{
    tb.innerHTML=rows.map((r,i)=>`<tr>
      <td><input data-tbl="journal" data-idx="${i}" data-f="date" value="${esc(r.date)}"></td>
      <td><input data-tbl="journal" data-idx="${i}" data-f="desc" value="${esc(r.desc)}"></td>
      <td><input inputmode="numeric" data-tbl="journal" data-idx="${i}" data-f="income" value="${esc(r.income)}"></td>
      <td><input inputmode="numeric" data-tbl="journal" data-idx="${i}" data-f="expense" value="${esc(r.expense)}"></td>
      <td><input data-tbl="journal" data-idx="${i}" data-f="who" value="${esc(r.who)}"></td>
      <td><button class="del" data-del="journal" data-idx="${i}">×</button></td></tr>`).join("");
    const inc=rows.reduce((a,r)=>a+num(r.income),0),exp=rows.reduce((a,r)=>a+num(r.expense),0);
    tf.innerHTML=`<tr class="totrow"><td>Итого</td><td></td><td><b style="color:var(--good)">+${fmt(inc)}</b></td><td><b style="color:var(--bad)">−${fmt(exp)}</b></td><td></td><td></td></tr>`;
  }
}
function updateTotals(name){
  const rows=state[name];
  const tf=document.querySelector("#"+name+" tfoot");
  if(!tf)return;
  if(name==="treasures"){
    const tot=rows.reduce((a,r)=>a+num(r.value),0);
    tf.innerHTML=`<tr class="totrow"><td>Итого</td><td><b>${fmt(tot)} зм</b></td><td></td><td></td></tr>`;
  }else if(name==="journal"){
    const inc=rows.reduce((a,r)=>a+num(r.income),0),exp=rows.reduce((a,r)=>a+num(r.expense),0);
    tf.innerHTML=`<tr class="totrow"><td>Итого</td><td></td><td><b style="color:var(--good)">+${fmt(inc)}</b></td><td><b style="color:var(--bad)">−${fmt(exp)}</b></td><td></td><td></td></tr>`;
  }
}
function renderAll(){
  renderWallets();
  if(P.features.lk) renderLKFields();
  renderTable("items");renderTable("treasures");renderTable("magic");renderTable("journal");renderWeight();fillWallets();
}
function toast(msg,kind){
  const t=document.getElementById("toast");t.textContent=msg;
  t.classList.remove("crit");
  if(kind)t.classList.add(kind);
  t.classList.add("show");
  clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("show","crit"),2400);
}

const ITEMS=CATALOG==="magic"
  ? (window[ITEMS_GLOBAL]||[]).map(it=>({name:it[0]||"",eng:it[1]||"",rarity:it[2]||"",type:it[3]||"",url:it[4]||""}))
  : (window[ITEMS_GLOBAL]||[]).map(it=>({name:it[0]||"",category:it[1]||"",weight:it[2]||0,price:it[3]||""}));
const PICKOVERLAY=document.getElementById("pickOverlay");
let pickIdx=-1, pickTable="magic";
function normq(s){return String(s||"").toLowerCase().replace(/ё/g,"е");}
function itemMeta(it){
  return [it.category, it.price, it.weight ? it.weight + " фнт" : ""].filter(Boolean).join(" · ");
}
function renderPickList(q){
  const list=document.getElementById("pickList");
  const nq=normq(q.trim());
  const found=CATALOG==="magic"
    ? ITEMS.map((it,i)=>({it,i})).filter(o=>!nq||normq(o.it.name).includes(nq)||normq(o.it.eng).includes(nq))
    : ITEMS.map((it,i)=>({it,i})).filter(o=>!nq||normq(o.it.name).includes(nq));
  const shown=found.slice(0,120);
  document.getElementById("pickCount").textContent=ITEMS.length
    ? (nq?`Найдено: ${found.length}`:`Всего предметов: ${ITEMS.length}`)
    : "Список предметов не загружен.";
  list.innerHTML=shown.map(o=>`<div class="pick-row">`
    +`<button class="pick-item" data-pick-idx="${o.i}" role="option">`
    +`<span class="nm">${esc(o.it.name)}</span>`
    +`<span class="mt">${esc(CATALOG==="magic" ? [o.it.rarity,o.it.type].filter(Boolean).join(" · ") : itemMeta(o.it))}</span>`
    +`</button>`
    +`<a class="pick-open" href="${esc(CATALOG==="magic" ? (o.it.url||DND_SU_ITEMS) : EQUIP_URL)}" target="_blank" rel="noopener" aria-label="${esc(P.ui.pickOpenAria)}" title="${esc(P.ui.pickOpenTitle)}">↗</a>`
    +`</div>`).join("")
    +(found.length>shown.length?`<div class="hint" style="padding:8px 6px">Показаны первые ${shown.length} из ${found.length}. Уточни поиск.</div>`:"");
}
function openPick(table,idx){
  if(!ITEMS.length){toast("Список предметов не загружен");return;}
  pickTable=table||"magic";
  pickIdx=idx;
  document.getElementById("pickSearch").value="";
  renderPickList("");
  PICKOVERLAY.classList.add("open");
  document.body.classList.add("lock");
  setTimeout(()=>document.getElementById("pickSearch").focus(),80);
}
function closePick(){PICKOVERLAY.classList.remove("open");document.body.classList.remove("lock");pickIdx=-1;}
document.getElementById("pickClose").addEventListener("click",closePick);
PICKOVERLAY.addEventListener("click",e=>{if(e.target===PICKOVERLAY)closePick();});
document.getElementById("pickSearch").addEventListener("input",e=>renderPickList(e.target.value));
document.getElementById("pickList").addEventListener("click",e=>{
  const b=e.target.closest("[data-pick-idx]");if(!b)return;
  const it=ITEMS[+b.dataset.pickIdx];const r=state[pickTable][pickIdx];
  if(!it||!r)return;
  if(CATALOG==="magic"){
    r.item=it.name;
    r.url=it.url||"";
    if(!String(r.effect||"").trim())r.effect=[it.rarity,it.type].filter(Boolean).join(" · ");
    save();renderTable("magic");closePick();toast("Предмет выбран");
    return;
  }
  r.item=it.name;
  r.url="";
  r.weight=it.weight||0;
  r.qty=1;
  if(pickTable==="items"){
    if(!String(r.note||"").trim())r.note=it.price||"";
  }else if(!String(r.effect||"").trim())r.effect=it.price||"";
  save();renderTable(pickTable);closePick();toast("Предмет выбран");
});

function onField(e){
  const t=e.target;
  if(t.dataset.w){
    const w=state.wallets.find(x=>x.id===t.dataset.w);if(!w)return;
    const c=t.dataset.c;
    if(P.features.lk && c==="lk"){w.lk=t.value;updateWalletTotal(w.id);}
    else if(w.coins[c]!==undefined){w.coins[c]=t.value;updateWalletTotal(w.id);}
    save();
  }else if(P.features.lk && t.dataset.lk){
    state.lk[t.dataset.lk]=t.value;updateLK();save();
  }else if(t.dataset.tbl){
    const arr=state[t.dataset.tbl];const r=arr[+t.dataset.idx];if(!r)return;
    r[t.dataset.f]=t.value;
    if((t.dataset.tbl==="magic"||t.dataset.tbl==="items")&&t.dataset.f==="item"){
      r.url="";autoGrow(t);
      const a=t.closest("tr")&&t.closest("tr").querySelector(".linkbtn");
      if(a)a.href=itemUrl(r);
    }
    if(t.dataset.tbl==="treasures"||t.dataset.tbl==="journal")updateTotals(t.dataset.tbl);
    if(t.dataset.tbl==="items"||t.dataset.tbl==="magic"){
      if(t.dataset.f==="weight"||t.dataset.f==="qty")updateWeightTotals(t.dataset.tbl);
      if(t.dataset.f==="weight"||t.dataset.f==="qty"||t.dataset.f==="owner")renderWeight();
    }
    save();
  }
}
document.addEventListener("input",onField);
document.addEventListener("change",e=>{if(e.target.tagName==="SELECT")onField(e);});
window.addEventListener("resize",growAll);
document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.tab){switchTab(b.dataset.tab);return;}
  if(b.dataset.add){
    const n=b.dataset.add;
    if(n==="treasures")state.treasures.push({item:"",value:"",owner:""});
    if(n==="items")state.items.push({item:"",note:"",weight:0,qty:1,owner:""});
    if(n==="magic")state.magic.push({item:"",effect:"",weight:0,qty:1,owner:""});
    if(n==="journal")state.journal.push({date:"",desc:"",income:"",expense:"",who:""});
    renderTable(n);save();return;
  }
  if(b.dataset.pick){openPick(b.dataset.pick,+b.dataset.idx);return;}
  if(b.dataset.del){
    state[b.dataset.del].splice(+b.dataset.idx,1);renderTable(b.dataset.del);save();return;
  }
});
let prevTab="sheet", lastWalletSub="wallets";
function switchTab(id){
  if(id!=="data") prevTab=id;
  document.querySelectorAll("main > section.tab").forEach(s=>s.classList.toggle("active",s.id==="tab-"+id));
  document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("active",b.dataset.tab===id));
  if(id==="wallet") switchWalletSub(lastWalletSub);
  const fab=document.getElementById("fab");
  if(fab) fab.classList.toggle("show-fab", id==="wallet");
  growAll();
  window.scrollTo({top:0});
}
function switchWalletSub(sub){
  lastWalletSub=sub;
  document.querySelectorAll(".wallet-panel").forEach(p=>p.classList.toggle("active",p.id==="tab-"+sub));
  document.querySelectorAll("#walletSeg button").forEach(b=>b.classList.toggle("active",b.dataset.wsub===sub));
  growAll();
}
document.getElementById("walletSeg").addEventListener("click",e=>{
  const b=e.target.closest("button[data-wsub]"); if(b) switchWalletSub(b.dataset.wsub);
});
document.getElementById("dataBtn").addEventListener("click",()=>{
  const onData=document.getElementById("tab-data").classList.contains("active");
  switchTab(onData?prevTab:"data");
});
document.getElementById("backFromData").addEventListener("click",()=>switchTab(prevTab));

document.getElementById("print").addEventListener("click",()=>window.print());
document.getElementById("export").addEventListener("click",()=>{
  if(window.SheetApp) window.SheetApp.exportAll(); else toast("Приложение ещё загружается");
});
document.getElementById("importfile").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f)return;
  e.target.value="";
  if(window.SheetApp) window.SheetApp.importAll(f); else toast("Приложение ещё загружается");
});
document.getElementById("reset").addEventListener("click",()=>{
  if(window.SheetApp) window.SheetApp.resetAll(); else toast("Приложение ещё загружается");
});

let deferred=null;
window.addEventListener("beforeinstallprompt",e=>{
  e.preventDefault();deferred=e;document.getElementById("install").style.display="flex";
});
document.getElementById("install").addEventListener("click",async()=>{
  if(!deferred)return;deferred.prompt();await deferred.userChoice;deferred=null;
  document.getElementById("install").style.display="none";
});
if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    if(location.protocol==="https:"||location.hostname==="localhost"||location.hostname==="127.0.0.1"){
      navigator.serviceWorker.register("sw.js").catch(()=>{});
    }
  });
}
document.getElementById("stamp").textContent=P.stampPrefix+" · сохранено "+new Date().toLocaleString("ru-RU");
const versionEl=document.getElementById("appVersion");
if(versionEl) versionEl.textContent=P.appVersion;

const OVERLAY=document.getElementById("opOverlay");
let opType="expense";
function coinLabel(code){
  if(P.features.lk && code==="lk") return "ЛК";
  return (COINS.find(c=>c[0]===code)||[,code])[1];
}
function fillWallets(){
  const opts=state.wallets.map(w=>`<option value="${w.id}">${esc(w.name)}</option>`).join("");
  const f=document.getElementById("opFrom"), t=document.getElementById("opTo");
  if(!f)return;
  const pf=f.value, pt=t.value;
  f.innerHTML=opts; t.innerHTML=opts;
  if(pf) f.value=pf;
  if(pt) t.value=pt;
  if(state.wallets.length>1 && t.value===f.value) t.value=state.wallets[1].id;
}
function setOpType(t){
  opType=t;
  document.querySelectorAll("#opType button").forEach(b=>b.classList.toggle("active",b.dataset.opt===t));
  const fromW=document.getElementById("opFromWrap"), toW=document.getElementById("opToWrap");
  if(t==="expense"){fromW.style.display="";toW.style.display="none";document.getElementById("opFromLabel").textContent="У кого (списать)";}
  else if(t==="income"){fromW.style.display="none";toW.style.display="";document.getElementById("opToLabel").textContent="Кому (зачислить)";}
  else{fromW.style.display="";toW.style.display="";document.getElementById("opFromLabel").textContent="Откуда (списать)";document.getElementById("opToLabel").textContent="Куда (зачислить)";}
}
function openOp(){
  fillWallets(); setOpType(opType);
  document.getElementById("opAmount").value="";
  document.getElementById("opNote").value="";
  OVERLAY.classList.add("open"); document.body.classList.add("lock");
  setTimeout(()=>document.getElementById("opAmount").focus(),80);
}
function closeOp(){OVERLAY.classList.remove("open");document.body.classList.remove("lock");}
function adjustCoin(id,coin,delta){
  const w=state.wallets.find(x=>x.id===id); if(!w)return;
  if(P.features.lk && coin==="lk") w.lk=String(num(w.lk)+delta);
  else w.coins[coin]=String(num(w.coins[coin])+delta);
}
function nameOf(id){const w=state.wallets.find(x=>x.id===id);return w?w.name:id;}
function applyOp(){
  const amount=num(document.getElementById("opAmount").value);
  if(amount<=0){toast("Введите сумму");return;}
  const coin=document.getElementById("opCoin").value;
  const note=document.getElementById("opNote").value.trim();
  const fromId=document.getElementById("opFrom").value;
  const toId=document.getElementById("opTo").value;
  const today=new Date().toISOString().slice(0,10);
  const lab=coinLabel(coin);
  if(opType==="transfer"){
    if(fromId===toId){toast("Выберите разные кошельки");return;}
    adjustCoin(fromId,coin,-amount); adjustCoin(toId,coin,amount);
    state.journal.push({date:today,desc:note||("Перемещение "+fmt(amount)+" "+lab),income:"",expense:"",who:nameOf(fromId)+" → "+nameOf(toId)});
  }else if(opType==="expense"){
    adjustCoin(fromId,coin,-amount);
    state.journal.push({date:today,desc:note||("Расход "+fmt(amount)+" "+lab),income:"",expense:String(amount),who:nameOf(fromId)});
  }else{
    adjustCoin(toId,coin,amount);
    state.journal.push({date:today,desc:note||("Доход "+fmt(amount)+" "+lab),income:String(amount),expense:"",who:nameOf(toId)});
  }
  save(); renderAll(); closeOp(); toast("Записано в журнал");
}
document.getElementById("fab").addEventListener("click",openOp);
document.getElementById("opClose").addEventListener("click",closeOp);
document.getElementById("opCancel").addEventListener("click",closeOp);
document.getElementById("opApply").addEventListener("click",applyOp);
document.getElementById("opType").addEventListener("click",e=>{
  const b=e.target.closest("button[data-opt]"); if(b) setOpType(b.dataset.opt);
});
OVERLAY.addEventListener("click",e=>{if(e.target===OVERLAY)closeOp();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(PICKOVERLAY.classList.contains("open"))closePick();else if(OVERLAY.classList.contains("open"))closeOp();}});

window.toast=toast;
window.switchTab=switchTab;

window.WalletApp={
  getState:()=>state,
  refreshWeight:renderWeight,
  setState:(s)=>{
    if(P.features.legacyWallet){
      try{
        if(s&&(!s.version||s.version<3)&&!localStorage.getItem(P.id+"-wallet-pre-v3-backup"))localStorage.setItem(P.id+"-wallet-pre-v3-backup",JSON.stringify(s));
        if(s&&(!s.version||s.version<4)&&!localStorage.getItem(P.id+"-wallet-pre-v4-backup"))localStorage.setItem(P.id+"-wallet-pre-v4-backup",JSON.stringify(s));
      }catch(e){}
    }
    state=normalize(s);save();renderAll();
  },
  reset:()=>{state=def();save();renderAll();}
};
renderAll();
})();
