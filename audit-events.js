// audit-events.js — pomocné funkce pro /api/audit: "před → po" a značení vrácených řádků
const VALID = new Set(['VKLAD', 'VÝBĚR', 'PŘÍJEM', 'VÝDAJ']);
const ROLLBACKABLE_SHEETS = new Set(['Zbraně', 'Weed', 'Drogy', 'Chemky', 'Účetnictví']);   // Reserve Fond ne
const MARK_COL = 9;   // sloupec J: "ROLLBACK:<klíč původního řádku>"

const rowKey = (r) => [r[0], String(r[1] || '').toUpperCase(), r[2], r[3]].join('|');
const markerOf = (r) => { const m = String((r && r[MARK_COL]) || ''); return m.startsWith('ROLLBACK:') ? m.slice(9) : null; };

// Běžící stav v pořadí řádků v listu (stejná pravidla jako getStockSummary / getAccountingSummary).
function makeTracker(sekce) {
  const level = {};
  const ucet = sekce === 'Účetnictví' || sekce === 'Reserve Fond';
  return function step(r) {
    const typ = String((r && r[1]) || '').toUpperCase();
    if (ucet) {
      if (typ !== 'PŘÍJEM' && typ !== 'VÝDAJ') return null;
      const cur = String(r[3] || '').toUpperCase();
      if (cur !== 'USD' && cur !== 'PESOS') return null;
      const amt = parseFloat(String(r[2] ?? '0').replace(/\s/g, '').replace(',', '.')) || 0;
      const before = level[cur] || 0, after = before + (typ === 'PŘÍJEM' ? amt : -amt);
      level[cur] = after;
      return { what: cur === 'USD' ? 'Zůstatek SAD' : 'Zůstatek ₱', before, after };
    }
    if (typ !== 'VKLAD' && typ !== 'VÝBĚR') return null;
    const item = String(r[2] || '');
    if (!item) return null;
    const q = parseInt(r[3]) || 0;
    const before = level[item] || 0, after = before + (typ === 'VKLAD' ? q : -q);
    level[item] = after;
    return { what: item, before, after };
  };
}

function annotateRollbacks(events) {
  const rolled = new Set(events.filter((e) => e.rollbackOf).map((e) => e.sekce + '#' + e.rollbackOf));
  for (const e of events) {
    if (!e.rollbackOf && rolled.has(e.sekce + '#' + e.key)) e.rolledBack = true;
    e.rollbackable = ROLLBACKABLE_SHEETS.has(e.sekce) && VALID.has(e.typ) && !e.rollbackOf && !e.rolledBack;
  }
  return events;
}

module.exports = { VALID, ROLLBACKABLE_SHEETS, MARK_COL, rowKey, markerOf, makeTracker, annotateRollbacks };
