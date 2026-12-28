// Wersja poza claude.ai: ta sama baza co w panelu, ale w pamięci tej przeglądarki.
window.LocalPanel = (() => {
  const KEY = 'domowy-asystent-v1', COLS = ['terms', 'pantry', 'meals', 'supps', 'txns', 'budget', 'goals', 'body', 'days', 'profile'], subs = {};
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const load = () => { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : {}; };   // uszkodzony zapis ma dać błąd, nie pustą bazę
  const fire = col => { const rows = load()[col] || {}; (subs[col] || []).forEach(f => f({ docs: Object.keys(rows).map(id => ({ id, data: () => rows[id] })), metadata: { fromCache: false } })); };
  const change = (col, fn) => { const all = load(); all[col] = all[col] || {}; fn(all[col]); localStorage.setItem(KEY, JSON.stringify(all)); fire(col); };
  const db = {
    collection: col => ({ onSnapshot(next, fail) { (subs[col] = subs[col] || []).push(next); try { fire(col); } catch (e) { fail(e); } } }),
    doc: path => { const [col, id] = path.split('/'); return { set: async d => change(col, c => { c[id] = d; }), delete: async () => change(col, c => { delete c[id]; }) }; },
  };
  addEventListener('storage', e => { if (e.key === KEY) COLS.forEach(fire); });
  navigator.storage?.persist?.().catch(() => {});
  if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // Na iPhonie arkusz Udostępnij, gdzie indziej zwykłe pobranie.
  const share = async (name, type, text) => {
    const file = new File([text], name, { type });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const backup = () => JSON.stringify({ app: KEY, saved: new Date().toISOString(), data: load() });
  const parse = text => {
    const b = JSON.parse(text);
    if (b?.app !== KEY || !isObj(b.data)) throw new Error('To nie jest kopia Domowego asystenta.');
    const data = {};
    for (const col of COLS) { data[col] = {}; if (isObj(b.data[col])) for (const [id, d] of Object.entries(b.data[col])) if (isObj(d)) data[col][id] = d; }
    return data;
  };
  const box = document.createElement('div');
  box.className = 'gap empty';
  box.innerHTML = `<h3>Kopia danych</h3><p>Dane są tylko w tej przeglądarce. Wyczyszczenie danych witryn je usunie, dlatego co jakiś czas zapisz kopię.</p>
    <div class="chips"><button id="b-save">Zapisz kopię</button><button class="q" id="b-load">Wczytaj kopię</button></div><input id="b-file" type="file" accept=".json,application/json" hidden><p id="b-msg" role="status"></p>`;
  document.getElementById('v-profil').append(box);
  const $ = id => document.getElementById(id);
  $('b-save').onclick = () => {
    const d = new Date(), name = `domowy-asystent-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    share(name, 'application/json', backup());
  };
  $('b-load').onclick = () => $('b-file').click();
  $('b-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const data = parse(await f.text()); if (!confirm('Zastąpić wszystkie obecne dane tymi z kopii?')) return;
      localStorage.setItem(KEY, JSON.stringify(data)); COLS.forEach(fire); $('b-msg').textContent = 'Kopia wczytana.';
    } catch (err) { $('b-msg').textContent = 'Nie wczytano: ' + (err instanceof SyntaxError ? 'plik jest uszkodzony.' : err.message); }
  };
  return { db, share };
})();
