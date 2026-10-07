export const formatDate = (date, locale = 'en') =>
  new Date(date).toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' });

export const formatDateTime = (date, locale = 'en') =>
  `${formatDate(date, locale)} at ${new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

export const formatRelativeDay = (date, locale = 'en') =>
  new Date(date).toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
