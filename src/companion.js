const $ = id => document.getElementById(id);
const request = (action, value) => window.companion.request(action, value).catch(() => ({ error: t('요청에 실패했습니다.', 'The request failed.') }));
const roles = { top: t('탑', 'Top'), jungle: t('정글', 'Jungle'), mid: t('미드', 'Mid'), adc: t('원딜', 'ADC'), support: t('서포터', 'Support') };
const dateLocale = locale === 'ko' ? 'ko-KR' : 'en-US';
document.documentElement.lang = locale;
document.title = t('Nanum LoL — 경기 도우미', 'Nanum LoL — Match Companion');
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
  if (!match) return message('review-body', t('아직 완료된 경기 기록이 없습니다.', 'No completed matches recorded yet.'));
  const fields = [s => s && s.seconds > 0 && Number.isFinite(s.creepScore) ? s.creepScore * 60 / s.seconds : null,
    ...['kills', 'deaths', 'assists', 'wardScore'].map(key => s => s?.[key])];
  const fmt = value => Number.isFinite(value) ? Number(value.toFixed(2)) : '—';
  const rows = [[t('10분', '10 min'), '10'], [t('15분', '15 min'), '15'], [t('종료', 'End'), 'last']].flatMap(([label, key]) => {
    const get = record => key === 'last' ? record.last : record.checkpoints?.[key];
    const previous = match.previous.map(get).filter(Boolean);
    const result = [[label, ...fields.map(field => fmt(field(get(match))))]];
    if (previous.length) result.push([t(`이전 평균 (${previous.length}경기)`, `Previous average (${previous.length} ${previous.length === 1 ? 'match' : 'matches'})`), ...fields.map(field => {
      const values = previous.map(field).filter(Number.isFinite);
      return fmt(values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
    })]);
    return result;
  });
  table('review-body', [t('구간', 'Segment'), t('CS/분', 'CS/min'), t('킬', 'Kills'), t('데스', 'Deaths'), t('어시스트', 'Assists'), t('시야 점수', 'Vision score')], rows,
    `${match.name} · ${match.mode ?? t('모드 미확인', 'Mode unknown')} · ${t(`${Math.floor(match.last.seconds / 60)}분`, `${Math.floor(match.last.seconds / 60)} min`)} · ${match.result === 'Win' ? t('승리', 'Victory') : match.result === 'Lose' ? t('패배', 'Defeat') : t('결과 미확인', 'Result unknown')}`);
  if (match.coaching) {
    const line = node('p');
    line.append(node('strong', t('한 줄 복기: ', 'One-line review: ')), match.coaching);
    $('review-body').prepend(line);
  }
}
async function loadHistory() {
  const data = await request('history');
  if (!Array.isArray(data)) return message('review-body', data?.error ?? t('기록을 불러올 수 없습니다.', 'Could not load match history.'));
  const selected = matches[Number($('matches').value)]?.finishedAt;
  matches = data;
  options($('matches'), matches.map((match, index) => [index, `${new Date(match.finishedAt).toLocaleString(dateLocale)} · ${match.name}`]));
  const index = matches.findIndex(match => match.finishedAt === selected);
  if (index >= 0) $('matches').value = index;
  showReview();
}
async function loadCatalog() {
  if (catalog) return true;
  const data = await request('patch');
  if (!data?.champions) {
    for (const id of ['prep-body', 'patch-body']) message(id, data?.error ?? t('챔피언 목록을 읽을 수 없습니다.', 'Could not read the champion list.'));
    return false;
  }
  catalog = data;
  options($('prep-champion'), [['', t('챔피언 선택', 'Select champion')], ...data.champions.map(c => [c.key, c.name])]);
  options($('patch-champion'), [['', t('변경된 챔피언 전체', 'All changed champions')], ...data.champions.map(c => [c.key, c.name])]);
  return true;
}
function showPatch() {
  const key = Number($('patch-champion').value);
  const champions = catalog.champions.filter(c => key ? c.key === key : c.added || c.changes.length || c.notes.length);
  const lines = [node('p', `Data Dragon ${catalog.previous} → ${catalog.version} · ${t('Riot 공식 패치 노트', 'Official Riot patch notes')}${catalog.notesParsed ? '' : t(' (본문을 읽지 못함)', ' (could not read the text)')}`)];
  for (const champion of champions) {
    lines.push(node('h3', champion.name));
    const list = node('ul');
    const changes = [...champion.notes, ...champion.changes.map(c => `${c.label}: ${c.before} → ${c.after}`)];
    if (champion.added) changes.unshift(t('신규 챔피언', 'New champion'));
    list.append(...(changes.length ? changes : [t('확인된 변경이 없습니다.', 'No changes found.')]).map(line => node('li', line)));
    lines.push(list);
  }
  if (!champions.length) lines.push(node('p', t('확인된 챔피언 변경이 없습니다.', 'No champion changes found.')));
  $('patch-body').replaceChildren(...lines);
}
async function loadTier() {
  const id = ++tierRequest;
  message('tier-body', t('포지션별 승률을 불러오는 중…', 'Loading win rates by position…'));
  const data = await request('tier', $('tier-role').value);
  if (id !== tierRequest) return;
  if (!data?.rows?.length) return message('tier-body', data?.error ?? t('이 패치·포지션의 표본이 아직 없습니다.', 'No sample for this patch and position yet.'));
  table('tier-body', [t('순위', 'Rank'), t('챔피언', 'Champion'), t('승률', 'Win rate'), t('표본', 'Sample')], data.rows.map(r => [r.rank, r.name, r.win, r.games]), data.scope);
}
async function loadBuild() {
  const id = ++buildRequest;
  const key = Number($('prep-champion').value);
  if (!key) return message('prep-body', t('챔피언을 선택하세요.', 'Select a champion.'));
  message('prep-body', t('추천 빌드를 불러오는 중…', 'Loading recommended build…'));
  const data = await request('build', { key, role: $('prep-role').value });
  if (id !== buildRequest) return;
  if (!data?.rows?.length) return message('prep-body', data?.error ?? t('이 포지션의 추천 빌드 표본이 없습니다.', 'No recommended build sample for this position.'));
  table('prep-body', [t('구분', 'Type'), t('추천', 'Recommended'), t('승률', 'Win rate'), t('표본', 'Sample')], data.rows.map(r => [r.label, r.name, r.rate, r.games]), `${data.source} · ${data.sample}`);
}
async function pollPick() {
  if (view !== 'prep' || !$('follow-pick').checked || checkingPick || !catalog) return;
  checkingPick = true;
  try {
    const pick = await request('pick');
    if (view !== 'prep' || !$('follow-pick').checked) return;
    const position = pick?.position?.toLowerCase();
    const role = roleAliases[position] ?? position;
    $('pick-status').textContent = pick?.error ?? (!pick ? t('LoL 클라이언트 실행을 기다리는 중입니다.', 'Waiting for the LoL client to start.') :
      !pick.key ? t('챔피언 선택을 기다리는 중입니다. 직접 선택할 수도 있습니다.', 'Waiting for champion select. You can also choose manually.') : t('현재 로비의 내 픽을 읽었습니다.', 'Read your current lobby pick.'));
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
  message('profile-summary', t('Riot 프로필을 불러오는 중…', 'Loading Riot profile…'));
  $('profile-matches').replaceChildren();
  const data = await request('profile');
  if (view !== 'profile') return;
  if (!data?.result) return message('profile-summary', data?.error ?? t('선택한 프로필이 없습니다.', 'No profile selected.'));
  $('profile-name').textContent = data.id;
  const summary = data.result.summary ?? data.result;
  $('profile-summary').replaceChildren(...summary.split('\n').map(line => node('p', line)));
  const records = data.result.days?.flatMap(([date, games]) => games.map(game => ({ date, ...game })));
  if (!records?.length) return;
  const history = table('profile-matches', [t('날짜', 'Date'), t('결과', 'Result'), t('킬', 'Kills'), t('데스', 'Deaths'), t('어시스트', 'Assists')],
    records.map(({ date, win, kills, deaths, assists }) => [date, win ? t('승', 'Win') : t('패', 'Loss'), kills, deaths, assists]),
    t(`${data.champion} 최근 경기 · 한국 시간`, `${data.champion} recent matches · Korea time`));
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
