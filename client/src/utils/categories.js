// Single source of truth for category icons.
// Category colours: ONE colour per category, used by every chart/legend/badge, so a category never changes
// colour because its rank changed. Hues come from the validated categorical set (fixed order, colour-blind safe),
// deliberately NOT using the reserved status colours (red = over budget / critical).
const LIGHT = { Bills: '#2a78d6', Food: '#eb6834', Transport: '#1baf7a', Shopping: '#eda100', Entertainment: '#e87ba4', Savings: '#008300', Investments: '#6250d6' };
const DARK  = { Bills: '#3987e5', Food: '#d95926', Transport: '#199e70', Shopping: '#c98500', Entertainment: '#d55181', Savings: '#0ca30c', Investments: '#9085e9' };
const FALLBACK = { light: '#858480', dark: '#9b9a93' };   // custom / unknown categories
export const categoryColor = (name, theme = 'light') =>
  (theme === 'dark' ? DARK : LIGHT)[name] || FALLBACK[theme === 'dark' ? 'dark' : 'light'];
// Semantic (status) colours - never reused for categories
export const statusColor = (kind, theme = 'light') => ({
  good: theme === 'dark' ? '#0ca30c' : '#0b8f0b',
  warning: '#fab219',
  critical: theme === 'dark' ? '#e66767' : '#d03b3b',
}[kind]);

export const categoryIcons = {
  Food: '🍔',
  Shopping: '🛍️',
  Transport: '🚗',
  Bills: '📄',
  Entertainment: '🎮',
  Health: '💊',
  Savings: '💰',
  Investments: '📈',
};
