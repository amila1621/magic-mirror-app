export const STYLE_SCORE_MAX = 10;

export const formatStyleScore = (score, decimals = 1) => {
  if (score == null) return '--';
  return Number(score).toFixed(decimals);
};

export const styleScoreToPercent = (score) =>
  Math.round((score / STYLE_SCORE_MAX) * 100);
