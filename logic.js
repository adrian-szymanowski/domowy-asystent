// Czyste obliczenia: bez DOM i bez bazy. Używa ich panel, testy i scripts/feed.js.
const Logic = (() => {
  const DAY = 86400000;
  const num = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
  const pad = n => String(n).padStart(2, '0');
  const round = (n, step) => Math.round(n / step) * step;
  const clean2 = n => Math.round(n * 100) / 100;

  // Dzień jako "RRRR-MM-DD" w czasie lokalnym (nigdy toISOString: tam jest UTC).
  const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayNo = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const daysBetween = (from, to) => dayNo(to) - dayNo(from);
  const addDays = (iso, n) => new Date((dayNo(iso) + n) * DAY).toISOString().slice(0, 10);
  const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;

  // Dodaje miesiące. `anchor` to pierwotny dzień miesiąca, żeby 31 nie zamienił się na stałe w 28.
  const addMonths = (iso, months, anchor) => {
    const [y, m, d] = iso.split('-').map(Number), i = m - 1 + months;
    const yy = y + Math.floor(i / 12), mm = ((i % 12) + 12) % 12;
    const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
    return `${yy}-${pad(mm + 1)}-${pad(Math.min(anchor || d, last))}`;
  };

  // Załatwiony termin: cykliczny przechodzi na następny przyszły, jednorazowy zostaje zamknięty.
  const completeTerm = (term, today) => {
    const every = num(term.every) || 0;
    if (!every) return { ...term, done: today };
    const anchor = term.anchor || +term.due.slice(8);
    let due = term.due;
    do due = addMonths(due, every, anchor); while (due < today);
    return { ...term, due, anchor, lastDone: today };
  };

  const age = (birth, today) => {
    const y = +today.slice(0, 4) - +birth.slice(0, 4);
    return today.slice(5) < birth.slice(5) ? y - 1 : y;
  };

  // Metoda US Navy. Zwraca null, gdy brakuje wymiarów albo wynik jest niewiarygodny.
  const bodyFat = (sex, height, b) => {
    const w = num(b.waist), n = num(b.neck), h = num(b.hip);
    if (!w || !n || (sex === 'k' && !h)) return null;
    const girth = sex === 'k' ? w + h - n : w - n;
    if (girth <= 0) return null;
    const bf = sex === 'k'
      ? 495 / (1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(height)) - 450
      : 495 / (1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(height)) - 450;
    return bf >= 3 && bf <= 60 ? bf : null;
  };

  // MET brutto wg Compendium of Physical Activities (wartości zaokrąglone).
  const SPORTS = {
    spacer: ['Spacer', 3.5], marsz: ['Szybki marsz', 4.8], bieg: ['Bieg', 9], rower: ['Rower', 7],
    silownia: ['Siłownia', 5], plywanie: ['Pływanie', 6], joga: ['Joga / rozciąganie', 2.5], inne: ['Inna aktywność', 5],
  };
  // Netto (MET-1), bo spoczynek jest już policzony w zapotrzebowaniu bazowym.
  const burned = (sport, minutes, weight) => Math.round(((SPORTS[sport] || SPORTS.inne)[1] - 1) * weight * minutes / 60);

  // Zapotrzebowanie na konkretny dzień. null, gdy brakuje danych; { minor: true } poniżej 18 lat.
  const targets = (profile, body, activity, today) => {
    const height = num(profile?.height), weight = num(body?.weight);
    if (!height || !weight || !isDay(profile.birth) || !['k', 'm'].includes(profile.sex)) return null;
    const years = age(profile.birth, today);
    if (years < 18) return { minor: true };
    const bmi = weight / (height / 100) ** 2, bf = bodyFat(profile.sex, height, body);
    const bmr = bf != null
      ? 370 + 21.6 * weight * (1 - bf / 100)                                             // Katch-McArdle
      : 10 * weight + 6.25 * height - 5 * years + (profile.sex === 'm' ? 5 : -161);      // Mifflin-St Jeor
    const base = bmr * (num(profile.pal) || 1.4);
    const goal = profile.goal === 'redukcja' && bmi < 18.5 ? 'utrzymanie' : profile.goal || 'utrzymanie';
    const shift = goal === 'redukcja' ? -0.15 : goal === 'masa' ? 0.1 : 0;
    const act = (activity || []).reduce((s, a) => s + (num(a.kcal) || 0), 0);
    const minutes = (activity || []).reduce((s, a) => s + (num(a.min) || 0), 0);
    const own = num(profile.ownKcal);
    // Nigdy poniżej podstawowej przemiany materii.
    const kcal = round(Math.max((own || base * (1 + shift)), bmr) + act, 10);
    const ref = Math.min(weight, 27 * (height / 100) ** 2);   // przy dużej nadwadze liczymy od masy referencyjnej
    const p = Math.round(ref * (goal === 'utrzymanie' ? 1.6 : 1.8));
    const f = Math.round(Math.max(ref * 0.8, kcal * 0.28 / 9));
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    const water = round((num(profile.ownWater) || ref * 30) + minutes / 60 * 500, 50);
    return {
      kcal, p, f, c, water, act, bmi, bf, bmr: Math.round(bmr), base: Math.round(base), goal,
      method: bf != null ? 'Katch-McArdle' : 'Mifflin-St Jeor', noCut: goal !== (profile.goal || 'utrzymanie'),
      floor: (own || base * (1 + shift)) < bmr,
    };
  };

  const sumMeals = meals => meals.reduce((s, m) => {
    for (const k of ['kcal', 'p', 'f', 'c']) s[k] += num(m[k]) || 0;
    return s;
  }, { kcal: 0, p: 0, f: 0, c: 0 });

  const latest = (rows, today) => rows.filter(r => r.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;

  // Bieżący miesiąc: kategorie budżetu, wydatki i to, co zostało.
  const month = (txns, budget, today) => {
    const ym = today.slice(0, 7), rows = txns.filter(t => (t.date || '').startsWith(ym));
    const total = type => rows.filter(t => t.type === type).reduce((s, t) => s + (num(t.amount) || 0), 0);
    const spent = {};
    for (const t of rows) if (t.type === 'wydatek') spent[t.cat || 'Inne'] = (spent[t.cat || 'Inne'] || 0) + (num(t.amount) || 0);
    const cats = budget.map(b => ({ id: b.id, cat: b.cat, limit: num(b.limit) || 0, spent: clean2(spent[b.cat] || 0) }));
    for (const [cat, v] of Object.entries(spent)) if (!budget.some(b => b.cat === cat)) cats.push({ cat, limit: 0, spent: clean2(v) });
    const limit = cats.reduce((s, c) => s + c.limit, 0), out = clean2(total('wydatek'));
    return { income: clean2(total('przychod')), out, saved: clean2(total('oszczednosci')), limit, left: clean2(limit - out), cats };
  };

  const goalPlan = (goal, today) => {
    const target = num(goal.target) || 0, saved = num(goal.saved) || 0, left = Math.max(0, target - saved);
    let monthly = null;
    if (left && isDay(goal.by) && goal.by > today) {
      const months = Math.max(1, (+goal.by.slice(0, 4) - +today.slice(0, 4)) * 12 + +goal.by.slice(5, 7) - +today.slice(5, 7));
      monthly = Math.ceil(left / months);
    }
    return { left, monthly, share: target ? Math.min(1, saved / target) : 0 };
  };

  const openTerms = terms => terms.filter(t => !t.done && isDay(t.due)).sort((a, b) => (a.due < b.due ? -1 : 1));
  const expiring = (pantry, today, days = 7) => pantry
    .filter(p => isDay(p.expires) && daysBetween(today, p.expires) <= days).sort((a, b) => (a.expires < b.expires ? -1 : 1));

  // Skrót dla widgetu. Zawiera tylko to, co widget pokazuje.
  const feed = (db, today, at) => {
    const cut = (s, n) => String(s ?? '').slice(0, n);
    const day = (db.days || []).find(d => d.id === today) || {};
    const profile = (db.profile || []).find(p => p.id === 'me');
    const t = targets(profile, latest(db.body || [], today), day.activity, today);
    const eaten = sumMeals((db.meals || []).filter(m => m.date === today));
    const m = month(db.txns || [], db.budget || [], today), taken = day.supps || {};
    return {
      at, day: today,
      terms: openTerms(db.terms || []).slice(0, 12).map(x => ({ name: cut(x.title, 24), due: x.due, amount: num(x.amount) || 0 })),
      food: expiring(db.pantry || [], today, 30).slice(0, 8).map(x => ({ name: cut(x.name, 24), due: x.expires })),
      eat: t && !t.minor ? { goal: t.kcal, eaten: Math.round(eaten.kcal), protein: t.p, proteinEaten: Math.round(eaten.p), water: t.water, drunk: num(day.water) || 0 } : null,
      supps: { all: (db.supps || []).length, taken: (db.supps || []).filter(s => taken[s.id]).length },
      money: m.limit ? { limit: m.limit, out: m.out } : null,
      goals: (db.goals || []).filter(g => num(g.target)).slice(0, 4).map(g => ({ name: cut(g.name, 30), saved: num(g.saved) || 0, target: num(g.target) })),
    };
  };

  // Plik kalendarza (RFC 5545): wydarzenia całodniowe z alertami o 9:00. iPhone zachowuje najwyżej dwa alerty.
  const ics = (terms, today, stamp) => {
    const text = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
    const fold = line => {   // najwyżej 75 bajtów w wierszu
      let out = '', n = 0;
      for (const ch of line) { const c = ch.codePointAt(0), size = c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4; if (n + size > 73) { out += '\r\n '; n = 1; } out += ch; n += size; }
      return out;
    };
    const rule = t => {
      const every = num(t.every) || 0, day = t.anchor || +t.due.slice(8);
      if (!every) return [];
      if (every % 12 === 0 && t.due.slice(5) !== '02-29') return [`RRULE:FREQ=YEARLY;INTERVAL=${every / 12}`];
      // Dni 29-31: w krótszym miesiącu ostatni istniejący dzień.
      const days = day > 28 ? `;BYMONTHDAY=${[28, 29, 30, 31].filter(d => d <= day).join(',')};BYSETPOS=-1` : '';
      return [`RRULE:FREQ=MONTHLY;INTERVAL=${every}${days}`];
    };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Domowy asystent//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    for (const t of terms) {
      const soon = !(num(t.every) || 0) && daysBetween(today, t.due) < 7, info = [num(t.amount) ? `Kwota: ${String(t.amount).replace('.', ',')} zł` : '', t.note || ''].filter(Boolean).join('\n');
      lines.push('BEGIN:VEVENT', `UID:${t.id}@domowy-asystent`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${t.due.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(t.due, 1).replace(/-/g, '')}`, `SUMMARY:${text(t.title)}`,
        ...(info ? [`DESCRIPTION:${text(info)}`] : []), 'TRANSP:TRANSPARENT', ...rule(t));
      for (const trigger of soon ? ['-PT15H', 'PT9H'] : ['-PT159H', '-PT15H']) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
      lines.push('END:VEVENT');
    }
    return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  };

  return { ics, num, isoDay, isDay, dayNo, daysBetween, addDays, addMonths, completeTerm, age, bodyFat, SPORTS, burned, targets, sumMeals, latest, month, goalPlan, openTerms, expiring, feed };
})();
if (typeof module !== 'undefined') module.exports = Logic;
