const $ = id => document.getElementById(id);
const request = (action, value) => window.companion.request(action, value).catch(() => ({ error: '요청에 실패했습니다.' }));
const roles = { top: '탑', jungle: '정글', mid: '미드', adc: '원딜', support: '서포터' };
const roleAliases = { middle: 'mid', bottom: 'adc', utility: 'support' };
const views = ['review', 'prep', 'patch', 'tier', 'profile'];
let view, catalog, matches = [], buildRequest = 0, tierRequest = 0, checkingPick = false, lastPick;
function node(tag, text) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
}
function options(select, pairs) {
  select.replaceChildren(...pairs.map(([key, name]) => new Option(name, key)));
}
function message(id, text) { $(id).replaceChildren(node('p', text)); }
function table(id, headers, rows, caption) {
  const result = node('table');
  if (caption) result.createCaption().textContent = caption;
  const head = result.createTHead().insertRow();
  for (const title of headers) head.append(node('th', title));
  const body = result.createTBody();
  for (const row of rows) for (const [index, cell] of row.entries()) {
    if (index === 0) body.insertRow();
    body.rows[body.rows.length - 1].insertCell().textContent = cell ?? '—';
  }
  $(id).replaceChildren(result);
  return result;
}
for (const id of ['prep-role', 'tier-role']) {
  options($(id), Object.entries(roles));
  $(id).value = 'mid';
}
function showReview() {
  const match = matches[Number($('matches').value)];
  if (!match) return message('review-body', '아직 완료된 경기 기록이 없습니다.');
  const fields = [s => s && s.seconds > 0 && Number.isFinite(s.creepScore) ? s.creepScore * 60 / s.seconds : null,
    ...['kills', 'deaths', 'assists', 'wardScore'].map(key => s => s?.[key])];
  const fmt = value => Number.isFinite(value) ? Number(value.toFixed(2)) : '—';
  const rows = [['10분', '10'], ['15분', '15'], ['종료', 'last']].flatMap(([label, key]) => {
    const get = record => key === 'last' ? record.last : record.checkpoints?.[key];
    const previous = match.previous.map(get).filter(Boolean);
    const result = [[label, ...fields.map(field => fmt(field(get(match))))]];
    if (previous.length) result.push([`이전 평균 (${previous.length}경기)`, ...fields.map(field => {
      const values = previous.map(field).filter(Number.isFinite);
      return fmt(values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
    })]);
    return result;
  });
  table('review-body', ['구간', 'CS/분', '킬', '데스', '어시스트', '시야 점수'], rows,
    `${match.name} · ${match.mode ?? '모드 미확인'} · ${Math.floor(match.last.seconds / 60)}분 · ${match.result === 'Win' ? '승리' : match.result === 'Lose' ? '패배' : '결과 미확인'}`);
  if (match.coaching) {
    const line = node('p');
    line.append(node('strong', '한 줄 복기: '), match.coaching);
    $('review-body').prepend(line);
  }
}
async function loadHistory() {
  const data = await request('history');
  if (!Array.isArray(data)) return message('review-body', data?.error ?? '기록을 불러올 수 없습니다.');
  const selected = matches[Number($('matches').value)]?.finishedAt;
  matches = data;
  options($('matches'), matches.map((match, index) => [index, `${new Date(match.finishedAt).toLocaleString('ko-KR')} · ${match.name}`]));
  const index = matches.findIndex(match => match.finishedAt === selected);
  if (index >= 0) $('matches').value = index;
  showReview();
}
async function loadCatalog() {
  if (catalog) return true;
  const data = await request('patch');
  if (!data?.champions) {
    for (const id of ['prep-body', 'patch-body']) message(id, data?.error ?? '챔피언 목록을 읽을 수 없습니다.');
    return false;
  }
  catalog = data;
  options($('prep-champion'), [['', '챔피언 선택'], ...data.champions.map(c => [c.key, c.name])]);
  options($('patch-champion'), [['', '변경된 챔피언 전체'], ...data.champions.map(c => [c.key, c.name])]);
  return true;
}
function showPatch() {
  const key = Number($('patch-champion').value);
  const champions = catalog.champions.filter(c => key ? c.key === key : c.added || c.changes.length || c.notes.length);
  const lines = [node('p', `Data Dragon ${catalog.previous} → ${catalog.version} · Riot 공식 패치 노트${catalog.notesParsed ? '' : ' (본문을 읽지 못함)'}`)];
  for (const champion of champions) {
    lines.push(node('h3', champion.name));
    const list = node('ul');
    const changes = [...champion.notes, ...champion.changes.map(c => `${c.label}: ${c.before} → ${c.after}`)];
    if (champion.added) changes.unshift('신규 챔피언');
    list.append(...(changes.length ? changes : ['확인된 변경이 없습니다.']).map(line => node('li', line)));
    lines.push(list);
  }
  if (!champions.length) lines.push(node('p', '확인된 챔피언 변경이 없습니다.'));
  $('patch-body').replaceChildren(...lines);
}
async function loadTier() {
  const id = ++tierRequest;
  message('tier-body', '포지션별 승률을 불러오는 중…');
  const data = await request('tier', $('tier-role').value);
  if (id !== tierRequest) return;
  if (!data?.rows?.length) return message('tier-body', data?.error ?? '이 패치·포지션의 표본이 아직 없습니다.');
  table('tier-body', ['순위', '챔피언', '승률', '표본'], data.rows.map(r => [r.rank, r.name, r.win, r.games]), data.scope);
}
async function loadBuild() {
  const id = ++buildRequest;
  const key = Number($('prep-champion').value);
  if (!key) return message('prep-body', '챔피언을 선택하세요.');
  message('prep-body', '추천 빌드를 불러오는 중…');
  const data = await request('build', { key, role: $('prep-role').value });
  if (id !== buildRequest) return;
  if (!data?.rows?.length) return message('prep-body', data?.error ?? '이 포지션의 추천 빌드 표본이 없습니다.');
  table('prep-body', ['구분', '추천', '승률', '표본'], data.rows.map(r => [r.label, r.name, r.rate, r.games]), `${data.source} · ${data.sample}`);
}
async function pollPick() {
  if (view !== 'prep' || !$('follow-pick').checked || checkingPick || !catalog) return;
  checkingPick = true;
  try {
    const pick = await request('pick');
    if (view !== 'prep' || !$('follow-pick').checked) return;
    const position = pick?.position?.toLowerCase();
    const role = roleAliases[position] ?? position;
    $('pick-status').textContent = pick?.error ?? (!pick ? 'LoL 클라이언트 실행을 기다리는 중입니다.' :
      !pick.key ? '챔피언 선택을 기다리는 중입니다. 직접 선택할 수도 있습니다.' : '현재 로비의 내 픽을 읽었습니다.');
    const signature = pick?.key ? `${pick.key}/${role}` : undefined;
    if (signature === lastPick) return;
    lastPick = signature;
    if (!signature || !catalog.champions.some(c => c.key === pick.key)) return;
    $('prep-champion').value = pick.key;
    if (Object.hasOwn(roles, role)) $('prep-role').value = role;
    void loadBuild();
  } finally { checkingPick = false; }
}
async function loadProfile() {
  message('profile-summary', 'Riot 프로필을 불러오는 중…');
  $('profile-matches').replaceChildren();
  const data = await request('profile');
  if (view !== 'profile') return;
  if (!data?.result) return message('profile-summary', data?.error ?? '선택한 프로필이 없습니다.');
  $('profile-name').textContent = data.id;
  const summary = data.result.summary ?? data.result;
  $('profile-summary').replaceChildren(...summary.split('\n').map(line => node('p', line)));
  const records = data.result.days?.flatMap(([date, games]) => games.map(game => ({ date, ...game })));
  if (!records?.length) return;
  const history = table('profile-matches', ['날짜', '결과', '킬', '데스', '어시스트'],
    records.map(({ date, win, kills, deaths, assists }) => [date, win ? '승' : '패', kills, deaths, assists]),
    `${data.champion} 최근 경기 · 한국 시간`);
  for (let i = 0; i < records.length; i++) {
    history.tBodies[0].rows[i].cells[1].className = records[i].win ? 'result-win' : 'result-loss';
  }
}
async function show(next) {
  view = next;
  for (const id of views) $(id).hidden = id !== next;
  for (const tab of document.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === next));
  if (next === 'review') await loadHistory();
  else if (next === 'profile') await loadProfile();
  else if (next === 'tier') await loadTier();
  else if (await loadCatalog() && view === next) {
    if (next === 'patch') showPatch();
    else { void loadBuild(); void pollPick(); }
  }
}
for (const tab of document.querySelectorAll('[data-view]')) tab.onclick = () => void show(tab.dataset.view);
$('matches').onchange = showReview;
$('refresh-history').onclick = loadHistory;
$('patch-champion').onchange = () => { if (catalog) showPatch(); };
$('tier-role').onchange = loadTier;
$('official-notes').onclick = () => void request('open-notes');
$('prep-champion').onchange = () => { $('follow-pick').checked = false; void loadBuild(); };
$('prep-role').onchange = loadBuild;
$('follow-pick').onchange = () => { lastPick = undefined; void pollPick(); };
$('choose-lockfile').onclick = async () => {
  const result = await request('choose-lockfile');
  if (result?.error) $('pick-status').textContent = result.error;
  else if (result) { $('follow-pick').checked = true; lastPick = undefined; void pollPick(); }
};
setInterval(pollPick, 2000);
const initial = new URLSearchParams(location.search).get('view');
void show(views.includes(initial) ? initial : 'review');
