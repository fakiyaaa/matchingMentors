/**
 * Sign-ups from a spreadsheet (for example a Google Form's responses,
 * downloaded as CSV). Pure functions, no DOM, no storage.
 *
 * A column counts when its header is a question's id or its label for
 * either role. The role column is headed "Role" or mentions both "mentee" and "mentor".
 */
const Import = (() => {
  'use strict';

  const norm = (s) => String(s || '').trim().toLowerCase();

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim()));
  }

  function questionFor(header, questions) {
    const h = norm(header);
    return questions.find((q) => {
      const labels = typeof q.label === 'string' ? [q.label] : Object.values(q.label || {});
      return norm(q.id) === h || labels.some((l) => norm(l) === h);
    });
  }

  function roleOf(value) {
    const v = norm(value);
    if (v.includes('mentee')) return 'mentee';
    if (v.includes('mentor')) return 'mentor';
    return null;
  }

  /** Returns { profiles, skipped }; skipped rows have no role or no name. */
  function toProfiles(text, questions) {
    const [header, ...rows] = parseCsv(text);
    if (!header) return { profiles: [], skipped: 0 };
    const roleCol = header.findIndex((h) => norm(h) === 'role' || (norm(h).includes('mentee') && norm(h).includes('mentor')));
    const cols = header.map((h) => questionFor(h, questions));
    const profiles = [];
    let skipped = 0;
    for (const row of rows) {
      const role = roleOf(row[roleCol]);
      const p = { role, imported: true };
      cols.forEach((q, i) => {
        if (!q || q.id === 'role') return;
        const raw = String(row[i] || '').trim();
        p[q.id] = q.type === 'multi' ? raw.split(/\s*[,;]\s*/).filter(Boolean) : raw;
      });
      if (!role || !p.name) { skipped++; continue; }
      p.id = `import-${role}-${norm(p.contact || p.name).replace(/[^a-z0-9@.]+/g, '-')}`;
      profiles.push(p);
    }
    return { profiles, skipped };
  }

  return { parseCsv, toProfiles };
})();

if (typeof module !== 'undefined') module.exports = { Import };
