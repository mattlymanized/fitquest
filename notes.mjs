// Tester notes: a NOTE / BUG button on both pages. Saves to data/notes.json in fitquest-data.
// Saved on the phone first, then merged into the file by id, so nothing is lost offline.
const OWNER = 'mattlymanized', REPO = 'fitquest-data', FILE = 'data/notes.json';
const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE}`;
const PENDING = 'fq.notes.pending';
const TYPES = ['BUG', 'IDEA', 'NOTE'];
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = b64 => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0))));
const enc = obj => { let s = ''; new TextEncoder().encode(JSON.stringify(obj, null, 2) + '\n').forEach(b => (s += String.fromCharCode(b))); return btoa(s); };

function local(tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

let busy = false, again = false;
export async function flushNotes(token) {
  const p = get(PENDING, {});
  if (!token || !Object.keys(p).length) return true;
  if (busy) { again = true; return false; }
  busy = true;
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  try {
    for (let i = 0; i < 4; i++) {
      const r0 = await fetch(API, { headers: h, cache: 'no-store' });
      if (r0.status !== 200 && r0.status !== 404) return false;
      const j = r0.status === 200 ? await r0.json() : null;
      const notes = (j ? dec(j.content).notes || [] : []).filter(n => !p[n.id]);
      const merged = [...notes, ...Object.values(p)].sort((a, b) => a.at.localeCompare(b.at));
      const r = await fetch(API, { method: 'PUT', headers: h, body: JSON.stringify({ message: 'note', content: enc({ notes: merged }), ...(j ? { sha: j.sha } : {}) }) });
      if (r.ok) { const left = get(PENDING, {}); for (const id of Object.keys(p)) delete left[id]; set(PENDING, left); return true; }
      if (r.status !== 409 && r.status !== 422) return false;
    }
    return false;
  } catch { return false; }
  finally { busy = false; if (again) { again = false; flushNotes(token); } }
}

// Opens the notes box over whatever page is showing. page: 'main' or 'sos'. context: a short line about what's on screen.
export function openNotes({ token, tz, page, context = '' }) {
  let type = 'BUG';
  const el = document.createElement('div');
  el.className = 'notesbox';
  el.innerHTML = `<div class="box">
      <h2>NOTE FOR LATER <span>TESTING</span></h2>
      <div class="ntypes">${TYPES.map(t => `<button data-t="${t}" class="${t === type ? 'on' : ''}">${t}</button>`).join('')}</div>
      <textarea id="ntext" rows="5" maxlength="1000" placeholder="What happened, or what you thought. Rough is fine."></textarea>
      <p class="nmsg" id="nmsg">${Object.keys(get(PENDING, {})).length ? `${Object.keys(get(PENDING, {})).length} NOTE(S) WAITING TO SAVE.` : ''}</p>
      <div class="nbtns"><button id="ncancel">CANCEL</button><button class="go" id="nsave">SAVE</button></div>
    </div>`;
  document.body.appendChild(el);
  const ta = el.querySelector('#ntext');
  setTimeout(() => ta.focus(), 50);
  el.querySelectorAll('.ntypes button').forEach(b => b.onclick = () => { type = b.dataset.t; el.querySelectorAll('.ntypes button').forEach(x => x.classList.toggle('on', x === b)); });
  el.querySelector('#ncancel').onclick = () => el.remove();
  el.querySelector('#nsave').onclick = async () => {
    const text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    const now = new Date(), l = local(typeof tz === 'function' ? tz() : tz);
    const note = { id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now.toISOString(), date: l.date, time: l.time, type, text, page, context, screen: `${window.innerWidth}x${window.innerHeight}`, standalone: !!(navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches) };
    const p = get(PENDING, {}); p[note.id] = note; set(PENDING, p);
    const btn = el.querySelector('#nsave'); btn.disabled = true; btn.textContent = 'SAVING...';
    const ok = await flushNotes(token);
    el.querySelector('#nmsg').textContent = ok ? 'SAVED. THANKS.' : 'KEPT ON THIS PHONE. IT SAVES NEXT TIME YOU\'RE ONLINE.';
    setTimeout(() => el.remove(), ok ? 900 : 2200);
  };
}
export { esc };
