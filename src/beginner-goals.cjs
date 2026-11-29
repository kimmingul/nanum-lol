const { t } = require('./locale.cjs');
const goals = () => [
  { text: t('미니언 체력을 보고 평타 막타 타이밍을 연습하세요.', 'Practice timing your last hits by watching minion health.'), cs: true },
  { text: t('정글 캠프를 하나 마칠 때마다 미니맵에서 아군 위치를 확인하세요.', 'After clearing each jungle camp, check your allies\' positions on the minimap.'), question: t('캠프를 마칠 때마다 미니맵에서 아군 위치를 확인했나요?', 'Did you check your allies\' positions on the minimap after each camp?') },
  { text: t('견제에 집중하기 전에 미니언 막타를 놓치지 않는 연습을 하세요.', 'Practice not missing minion last hits before focusing on harassing.'), cs: true },
  { text: t('막타를 챙기면서 서포터와 너무 멀어지지 않는 연습을 하세요.', 'Practice last hitting without drifting too far from your support.'), question: t('막타를 챙길 때 서포터와 떨어진 순간이 있었나요?', 'Did you drift away from your support while last hitting?') },
  { text: t('교전에 들어가기 전 원딜의 위치를 확인하는 습관을 연습하세요.', 'Practice checking your ADC\'s position before engaging.'), question: t('교전 전에 원딜이 따라올 수 있는 위치인지 확인했나요?', 'Before the fight, did you check that your ADC could follow up?') },
];
const fallback = () => ({
  text: t('미니맵에서 아군 위치를 자주 확인하는 습관을 연습하세요.', 'Practice checking your allies\' positions on the minimap often.'),
  question: t('미니맵을 보고 아군 위치를 확인한 순간이 있었나요?', 'Did you check your allies\' positions on the minimap?'),
});

function beginnerGoal(position) {
  return Number.isInteger(position) ? goals()[position] ?? fallback() : fallback();
}

function beginnerReview(position, checkpoint, last, previousCheckpoint) {
  const goal = beginnerGoal(position);
  if (!goal.cs) return `${goal.question} ${t('다음 판에도 같은 목표를 연습해 보세요.', 'Keep practicing the same goal next game.')}`;
  if (Number.isFinite(checkpoint?.creepScore)) {
    const current = checkpoint.creepScore;
    const previous = previousCheckpoint?.creepScore;
    if (!Number.isFinite(previous)) return t(`10분 무렵 CS ${current}개 · 비교할 이전 10분 기록이 없어요.`, `CS at around 10 min: ${current} · no earlier 10-minute record to compare.`);
    const change = current - previous;
    const baseline = t(`이전 비교 경기(${previous}개)`, `the earlier game (${previous})`);
    const difference = change > 0 ? t(`${baseline}보다 ${change}개 더 많아요`, `${change} more than ${baseline}`) :
      change < 0 ? t(`${baseline}보다 ${-change}개 더 적어요`, `${-change} fewer than ${baseline}`) : t(`${baseline}와 같아요`, `same as ${baseline}`);
    return t(`10분 무렵 CS ${current}개 · ${difference}.`, `CS at around 10 min: ${current} · ${difference}.`);
  }
  const observation = Number.isFinite(last?.creepScore) ? t(`경기 종료 CS ${last.creepScore}개.`, `CS at game end: ${last.creepScore}.`) : t('이번 경기의 CS 기록을 확인하지 못했어요.', 'Could not read CS for this game.');
  return `${observation} ${t('10분 기록이 없어 이전 경기와 비교하지 않았어요.', 'No 10-minute record, so no comparison with the earlier game.')}`;
}

const legacyQuestions = [
  ['캠프를 마칠 때마다 미니맵에서 아군 위치를 확인했나요?', 1],
  ['막타를 챙길 때 서포터와 떨어진 순간이 있었나요?', 3],
  ['교전 전에 원딜이 따라올 수 있는 위치인지 확인했나요?', 4],
  ['미니맵을 보고 아군 위치를 확인한 순간이 있었나요?', null],
];
const legacyCs = ['10분 무렵 CS', '경기 종료 CS', '이번 경기의 CS 기록을 확인하지 못했어요'];

function inferLegacyPracticePosition(coaching) {
  if (typeof coaching !== 'string') return undefined;
  const question = legacyQuestions.find(([prefix]) => coaching.startsWith(prefix));
  if (question) return question[1];
  return legacyCs.some(prefix => coaching.startsWith(prefix)) ? 0 : undefined;
}

module.exports = { beginnerGoal, beginnerReview, inferLegacyPracticePosition };
