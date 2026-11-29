const goals = [
  { text: '미니언 체력을 보고 평타 막타 타이밍을 연습하세요.', cs: true },
  { text: '정글 캠프를 하나 마칠 때마다 미니맵에서 아군 위치를 확인하세요.', question: '캠프를 마칠 때마다 미니맵에서 아군 위치를 확인했나요?' },
  { text: '견제에 집중하기 전에 미니언 막타를 놓치지 않는 연습을 하세요.', cs: true },
  { text: '막타를 챙기면서 서포터와 너무 멀어지지 않는 연습을 하세요.', question: '막타를 챙길 때 서포터와 떨어진 순간이 있었나요?' },
  { text: '교전에 들어가기 전 원딜의 위치를 확인하는 습관을 연습하세요.', question: '교전 전에 원딜이 따라올 수 있는 위치인지 확인했나요?' },
];
const fallback = {
  text: '미니맵에서 아군 위치를 자주 확인하는 습관을 연습하세요.',
  question: '미니맵을 보고 아군 위치를 확인한 순간이 있었나요?',
};

function beginnerGoal(position) {
  return Number.isInteger(position) ? goals[position] ?? fallback : fallback;
}

function beginnerReview(position, checkpoint, last, previousCheckpoint) {
  const goal = beginnerGoal(position);
  if (!goal.cs) return `${goal.question} 다음 판에도 같은 목표를 연습해 보세요.`;
  if (Number.isFinite(checkpoint?.creepScore)) {
    const current = checkpoint.creepScore;
    const previous = previousCheckpoint?.creepScore;
    if (!Number.isFinite(previous)) return `10분 무렵 CS ${current}개 · 비교할 이전 10분 기록이 없어요.`;
    const change = current - previous;
    const baseline = `이전 비교 경기(${previous}개)`;
    const difference = change > 0 ? `${baseline}보다 ${change}개 더 많아요` :
      change < 0 ? `${baseline}보다 ${-change}개 더 적어요` : `${baseline}와 같아요`;
    return `10분 무렵 CS ${current}개 · ${difference}.`;
  }
  const observation = Number.isFinite(last?.creepScore) ? `경기 종료 CS ${last.creepScore}개.` : '이번 경기의 CS 기록을 확인하지 못했어요.';
  return `${observation} 10분 기록이 없어 이전 경기와 비교하지 않았어요.`;
}

module.exports = { beginnerGoal, beginnerReview };
