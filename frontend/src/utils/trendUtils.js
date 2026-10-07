export const getTrendIcon = (direction) =>
  direction === 'up' ? 'trending-up' : direction === 'down' ? 'trending-down' : 'minus';

export const getTrendColor = (direction, colors) =>
  direction === 'up' ? colors.success : direction === 'down' ? colors.error : colors.muted;

export const getTrendSuffix = (direction) =>
  direction === 'up' ? ' — trending up.' : direction === 'down' ? ' — keep it up.' : '.';
