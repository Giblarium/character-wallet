/* Фича профиля «Эланор»: хоумбру-пакеты из ROOT.homebrew. */

function applyHomebrewFeature() {
  const clone = function (x) { return JSON.parse(JSON.stringify(x)); };
  (ROOT.homebrew || []).forEach(function (hb) {
    Object.keys(ROOT.levels).forEach(function (key) {
      const lvl = ROOT.levels[key];
      const lvlNum = lvl && lvl.meta ? int(lvl.meta.level, 0) : 0;
      if (lvlNum < hb.minLevel) return;
      if (hb.features) lvl.features = (lvl.features || []).concat(clone(hb.features));
      if (hb.bloodVoice) lvl.bloodVoice = clone(hb.bloodVoice);
      if (hb.resources) lvl.resources = (lvl.resources || []).concat(clone(hb.resources));
      const list = lvl.spells && lvl.spells.list;
      if (list && hb.spells) hb.spells.forEach(function (sp) { list.push(clone(sp)); });
      if (list && hb.spellPatches) {
        hb.spellPatches.forEach(function (p) {
          list.forEach(function (sp) { if (sp.name === p.name) Object.assign(sp, clone(p)); });
        });
      }
    });
  });
}
