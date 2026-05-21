export const STYLE_LEVELS = [
  { id: 1, name: 'Style Beginner',     minScore: 0,   maxScore: 3.9,  emoji: '👀', color: '#9E9E9E' },
  { id: 2, name: 'Getting There',      minScore: 4,   maxScore: 5.4,  emoji: '🌱', color: '#66BB6A' },
  { id: 3, name: 'Style Aware',        minScore: 5.5, maxScore: 6.4,  emoji: '✨', color: '#42A5F5' },
  { id: 4, name: 'Confident Dresser',  minScore: 6.5, maxScore: 7.4,  emoji: '💫', color: '#AB47BC' },
  { id: 5, name: 'Style Sharp',        minScore: 7.5, maxScore: 8.4,  emoji: '🔮', color: '#EC407A' },
  { id: 6, name: 'Mirror Approved',    minScore: 8.5, maxScore: 10,   emoji: '🪞', color: '#FFB300' },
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
