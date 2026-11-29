const { readFileSync, renameSync, writeFileSync } = require('node:fs');
const { beginnerReview, inferLegacyPracticePosition } = require('./beginner-goals.cjs');
const { locale } = require('./locale.cjs');

const checkpoints = [10, 15];

const comparableMatch = (a, b) => a.account === b.account && a.champion === b.champion && a.mode === b.mode;

function captureMatch(review, sample) {
  const { account, champion, name, mode, seconds, scores } = sample;
  if (!account || !champion || !Number.isFinite(seconds) || seconds < 0 || !scores) return;
  if (review.last && seconds < review.last.seconds) return;
  const values = {};
  for (const key of ['kills', 'deaths', 'assists', 'creepScore', 'wardScore']) {
    if (Number.isFinite(scores[key]) && scores[key] >= 0) values[key] = scores[key];
  }
  review.account = account;
  review.champion = champion;
  review.name = name ?? champion;
  review.mode = mode;
  review.last = { seconds, ...values };
  for (const minute of checkpoints) {
    if (!review.checkpoints[minute] && seconds >= minute * 60 && seconds < minute * 60 + 12) {
      review.checkpoints[minute] = review.last;
    }
  }
}

function openMatchHistory(path) {
  let matches = [];
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (Array.isArray(parsed)) matches = parsed.filter(match => match?.last && match.account && match.champion);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not read match history:', error.message);
  }
  return {
    append(review, result) {
      if (!review.last) return;
      const { practicePosition, ...record } = review;
      const previous = practicePosition === undefined ? undefined : matches.find(match => comparableMatch(match, record) &&
        Number.isFinite(match.checkpoints?.[10]?.creepScore));
      const previousCS = previous?.checkpoints[10].creepScore;
      const next = [{ ...record, practicePosition, previousCS, result, finishedAt: Date.now() }, ...matches].slice(0, 100);
      const temporary = `${path}.tmp`;
      writeFileSync(temporary, JSON.stringify(next), 'utf8');
      renameSync(temporary, path);
      matches = next;
      return practicePosition !== undefined;
    },
    list() {
      return matches.map((record, index) => {
        const { account, practicePosition, previousCS, coaching: savedCoaching, ...match } = record;
        const comparable = matches.slice(index + 1).filter(previous => comparableMatch(previous, record)).slice(0, 5);
        const previous = comparable.map(({ last, checkpoints }) => ({ last, checkpoints }));
        const legacy = practicePosition === undefined ? inferLegacyPracticePosition(savedCoaching) : undefined;
        const position = practicePosition === undefined ? legacy : practicePosition;
        const legacyBaseline = typeof savedCoaching === 'string' ? /이전 비교 경기\((\d+)개\)/.exec(savedCoaching) : null;
        const baseline = previousCS ?? (legacyBaseline ? Number(legacyBaseline[1]) : undefined);
        const coaching = position === undefined || (legacy !== undefined && locale() === 'ko') ? savedCoaching :
          beginnerReview(position, match.checkpoints?.[10], match.last, { creepScore: baseline });
        return { ...match, previous, coaching };
      });
    },
  };
}

module.exports = { captureMatch, openMatchHistory };
