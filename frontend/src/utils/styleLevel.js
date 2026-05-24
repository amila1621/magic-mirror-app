export const STYLE_LEVELS = [
  { id: 1, name: 'Style Beginner',     minScore: 0,   maxScore: 3.9,  emoji: '👀', color: '#9A8AA8' },
  { id: 2, name: 'Getting There',      minScore: 4,   maxScore: 5.4,  emoji: '🌱', color: '#5A9E7A' },
  { id: 3, name: 'Style Aware',        minScore: 5.5, maxScore: 6.4,  emoji: '✨', color: '#B87EA8' },
  { id: 4, name: 'Confident Dresser',  minScore: 6.5, maxScore: 7.4,  emoji: '💫', color: '#7B2D42' },
  { id: 5, name: 'Style Sharp',        minScore: 7.5, maxScore: 8.4,  emoji: '🔮', color: '#C9A870' },
  { id: 6, name: 'Mirror Approved',    minScore: 8.5, maxScore: 10,   emoji: '🪞', color: '#C9A870' },
];

export const getLevelFromScore = (averageScore) => {
  if (averageScore == null) return STYLE_LEVELS[0];
  return STYLE_LEVELS.find(
    (l) => averageScore >= l.minScore && averageScore <= l.maxScore
  ) || STYLE_LEVELS[0];
};

export const getProgressToNextLevel = (averageScore) => {
  const currentLevel = getLevelFromScore(averageScore);
  if (currentLevel.id === STYLE_LEVELS.length) return 100;
  const range = currentLevel.maxScore - currentLevel.minScore;
  const progress = averageScore - currentLevel.minScore;
  return Math.round((progress / range) * 100);
};

export const getScoreTagline = (score, trendDirection) => {
  if (score == null) return 'Analyse 5 outfits to unlock.';
  const level = getLevelFromScore(score);
  const suffix = trendDirection === 'up'
    ? ' — trending up.'
    : trendDirection === 'down'
      ? ' — keep it up.'
      : '.';
  return `${level.name}${suffix}`;
};
