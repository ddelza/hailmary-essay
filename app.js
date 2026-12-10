const DB_URL = 'https://gwangsu-on-default-rtdb.firebaseio.com';
const AUTH_KEY = 'hailmaryAuth';
const TEXT_IDS = ['oneline', 'scene', 'after'];
let cfg = null, student = null, server = null, stars = 0, picks = [];
let demo = false; // 교사 체험 모드: 서버에도 기기에도 저장하지 않음
let savedSnap = '', timer = null, chain = Promise.resolve();
const $ = id => document.getElementById(id);

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}
function fmt(ts) {
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
async function getJson(path) {
  const r = await fetch(`${DB_URL}/${path}.json`, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const myPath = () => `years/${cfg.year}/hailmary/${student.grade}-${student.ban}/${student.id}`;
const localKey = () => `hailmaryDraft:${cfg.year}:${student.id}`;

/* 화면 만들기: 답 칸은 처음에 모두 만들어 두고 보이기만 바꿈 (한글 입력이 끊기지 않게) */
for (let i = 1; i <= 5; i++) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = '★'; b.setAttribute('aria-label', `${i}점`);
  b.onclick = () => { stars = i; drawStars(); changed(); };
  $('stars').append(b);
}
$('topics').innerHTML = TOPICS.map(t => `<button type="button" class="topic" id="t_${t.key}" aria-pressed="false">
  <span class="ic">${t.icon}</span><span class="fd">${t.field}</span><b>${t.title}</b></button>`).join('');
$('answers').innerHTML = TOPICS.map(t => `<div class="answer hidden" id="box_${t.key}">
  <h3>${t.icon} ${t.title}</h3><p>${t.intro}</p><p class="ask">${t.ask}</p>
  <ul>${t.hints.map(h => `<li>${h}</li>`).join('')}</ul>
  <textarea id="a_${t.key}" aria-label="${t.title}"></textarea></div>`).join('');
TOPICS.forEach(t => { $('t_' + t.key).onclick = () => togglePick(t.key); });

function drawStars() {
  [...$('stars').children].forEach((b, i) => {
    b.classList.toggle('on', i < stars);
    b.setAttribute('aria-pressed', i + 1 === stars);
  });
}
function drawPicks() {
  TOPICS.forEach(t => {
    const on = picks.includes(t.key);
    $('t_' + t.key).setAttribute('aria-pressed', on);
    $('box_' + t.key).classList.toggle('hidden', !on);
  });
  $('pickLabel').textContent = `${picks.length}개 고름`;
}
function togglePick(key) {
  if (picks.includes(key)) picks = picks.filter(k => k !== key);
  else picks = [...picks, key];
  drawPicks(); changed();
}

function collect() {
  const answers = {};
  TOPICS.forEach(t => { const v = $('a_' + t.key).value; if (v.trim()) answers[t.key] = v; });
  return { stars, oneline: $('oneline').value, scene: $('scene').value, after: $('after').value, picks: [...picks], answers };
}
function fill(d) {
  d = d || {};
  stars = d.stars || 0;
  picks = (d.picks || []).filter(k => TOPICS.some(t => t.key === k));
  TEXT_IDS.forEach(id => { $(id).value = d[id] || ''; });
  TOPICS.forEach(t => { $('a_' + t.key).value = (d.answers || {})[t.key] || ''; });
  drawStars(); drawPicks();
}
const snap = () => JSON.stringify(collect());

/* 입장 */
async function onLogin() {
  const id = $('inputId').value.trim(), name = $('inputName').value.trim(), err = $('loginError');
  err.textContent = '';
  if (!/^\d{4}$/.test(id)) { err.textContent = '학번은 4자리 숫자로 입력해 주세요.'; return; }
  if (!name) { err.textContent = '이름을 입력해 주세요.'; return; }
  const btn = $('loginBtn'); btn.disabled = true; btn.textContent = '확인 중...';
  try {
    cfg = cfg || await getJson('config/current');
    let s;
    if (id === '3000' && name === '김병선') s = { id, name, grade: 3, ban: 'T', num: 0 }; // 교사 시험용
    else {
      const rec = await getJson(`years/${cfg.year}/students/${id}`);
      if (!rec || String(rec.name).trim() !== name) { err.textContent = '학번 또는 이름이 명단과 달라요. 다시 확인해 주세요.'; return; }
      if (String(rec.grade) !== '3') { err.textContent = '3학년만 작성할 수 있어요.'; return; }
      s = { id, name: rec.name, grade: rec.grade, ban: rec.ban, num: rec.num };
    }
    await enter(s);
  } catch (e) {
    err.textContent = '연결에 문제가 있어요. 잠시 후 다시 입장해 주세요.';
  } finally { btn.disabled = false; btn.textContent = '입장하기'; }
}
async function enter(s) {
  cfg = cfg || await getJson('config/current');
  student = s;
  // 서버 글을 못 읽은 채 들어가면 쓴 글을 덮을 수 있으므로 입장을 막음
  try { server = await getJson(myPath()); } catch (e) { student = null; throw e; }
  localStorage.setItem(AUTH_KEY, JSON.stringify(s));
  fill(server); savedSnap = snap();
  $('whoLabel').textContent = s.ban === 'T' ? `교사 시험용 · ${s.name}` : `${s.grade}학년 ${s.ban}반 ${s.num}번 ${s.name}`;
  $('stepLogin').classList.add('hidden'); $('stepWrite').classList.remove('hidden');
  drawStatus();
  let local = null;
  try { local = JSON.parse(localStorage.getItem(localKey())); } catch (e) {}
  if (local && (!server || local.at > server.updatedAt)) {
    fill(local.d); toast('저장하지 못했던 글을 불러왔어요.'); changed();
  }
}

function startDemo() {
  demo = true; server = null;
  student = { id: 'demo', name: '체험', grade: 3, ban: 'demo', num: 0 };
  fill(null); savedSnap = snap();
  $('whoLabel').textContent = '선생님 체험 중';
  $('demoBar').classList.remove('hidden');
  $('stepLogin').classList.add('hidden'); $('stepWrite').classList.remove('hidden');
  drawStatus(); scrollTo(0, 0);
}

/* 저장 */
function drawStatus() {
  const b = $('statusBadge');
  if (server && server.status === 'submitted') { b.className = 'badge ok'; b.textContent = `제출 완료 ${fmt(server.submittedAt)}`; }
  else if (server) { b.className = 'badge warn'; b.textContent = '작성 중 · 아직 제출 전'; }
  else { b.className = 'badge none'; b.textContent = '작성 전'; }
  $('saveLabel').textContent = server ? `${fmt(server.updatedAt)}에 저장됨` : '쓰는 동안 자동으로 저장돼요.';
  if (demo) $('saveLabel').textContent = '체험 모드라 저장되지 않아요.';
}
function changed() {
  if (!student || demo) return;
  try { localStorage.setItem(localKey(), JSON.stringify({ d: collect(), at: Date.now() })); } catch (e) {}
  $('saveLabel').textContent = '저장 대기 중...';
  clearTimeout(timer);
  timer = setTimeout(() => save(false).catch(() => {}), 3000);
}
// 저장은 한 줄로 세워 차례대로 (자동 저장이 제출을 덮지 않게)
function save(submit) {
  chain = chain.catch(() => {}).then(() => doSave(submit));
  return chain;
}
async function doSave(submit) {
  if (!student) return;
  const s = snap();
  if (demo) {
    if (submit) { server = { status: 'submitted', submittedAt: Date.now(), updatedAt: Date.now() }; drawStatus(); }
    return;
  }
  if (!submit && s === savedSnap) {
    try { localStorage.removeItem(localKey()); } catch (e) {}
    drawStatus(); return;
  }
  const now = Date.now(), was = !!server && server.status === 'submitted';
  const data = { ...student, ...JSON.parse(s), status: submit || was ? 'submitted' : 'draft', updatedAt: now,
    submittedAt: submit ? now : (server && server.submittedAt) || null };
  try {
    const r = await fetch(`${DB_URL}/${myPath()}.json`, { method: 'PUT', body: JSON.stringify(data) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch (e) {
    $('saveLabel').textContent = '저장하지 못했어요. 인터넷 연결을 확인해 주세요. 10초 뒤 다시 저장해요.';
    clearTimeout(timer); timer = setTimeout(() => save(false).catch(() => {}), 10000);
    throw e;
  }
  server = data; savedSnap = s;
  const same = snap() === s; // 저장하는 사이에 더 쓴 글이 있으면 임시본을 지우지 않음
  if (same) { try { localStorage.removeItem(localKey()); } catch (e) {} }
  if (same || submit) drawStatus();
}

function missing() {
  const d = collect();
  if (!d.stars) return ['별점을 골라 주세요.', 'stars'];
  if (!d.oneline.trim()) return ['한 줄 평을 써 주세요.', 'oneline'];
  if (!d.scene.trim()) return ['기억에 남는 장면을 써 주세요.', 'scene'];
  if (d.picks.length < PICK_MIN) return [`생각 넓히기 주제를 ${PICK_MIN}개 이상 골라 주세요.`, 'topics'];
  for (const k of d.picks) {
    if (!d.answers[k]) return [`‘${TOPICS.find(t => t.key === k).title}’에 생각을 써 주세요. 쓰지 않을 주제는 카드를 한 번 더 누르면 빠져요.`, 'a_' + k];
  }
  if (!d.after.trim()) return ['‘영화를 보고 난 뒤의 나’를 써 주세요.', 'after'];
  return null;
}
async function onSubmit() {
  const m = missing();
  $('submitError').textContent = m ? m[0] : '';
  if (m) {
    toast(m[0]);
    const el = $(m[1]);
    el.scrollIntoView({ block: 'center' });
    (el.matches('input,textarea') ? el : el.querySelector('button')).focus({ preventScroll: true });
    return;
  }
  const btn = $('submitBtn'); btn.disabled = true; btn.textContent = '제출 중...';
  clearTimeout(timer);
  try { await save(true); toast(demo ? '체험 제출이에요. 실제로는 저장되지 않았어요.' : '제출했어요. 수고했어요! 🚀'); }
  catch (e) { $('submitError').textContent = '제출하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'; }
  finally { btn.disabled = false; btn.textContent = '제출하기'; }
}
async function onLogout() {
  if (demo) { location.reload(); return; }
  clearTimeout(timer);
  try { await save(false); }
  catch (e) { if (!confirm('아직 저장하지 못한 글이 있어요. 이 기기에만 남아 있는데 그래도 나갈까요?')) return; }
  student = null; localStorage.removeItem(AUTH_KEY); location.reload();
}

$('loginBtn').onclick = onLogin;
$('demoBtn').onclick = startDemo;
$('submitBtn').onclick = onSubmit;
$('logoutBtn').onclick = onLogout;
['inputId', 'inputName'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) onLogin(); }));
$('stepWrite').addEventListener('input', changed);
window.addEventListener('beforeunload', e => { if (student && !demo && snap() !== savedSnap) { e.preventDefault(); e.returnValue = ''; } });

(async () => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(AUTH_KEY)); } catch (e) {}
  if (!s || !s.id) return;
  try { await enter(s); } catch (e) { $('loginError').textContent = '연결에 문제가 있어요. 잠시 후 다시 입장해 주세요.'; }
})();
