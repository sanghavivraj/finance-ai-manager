/** @type {import('tailwindcss').Config} */
// Design tokens. Neutrals are warm and higher-contrast than Tailwind's default slate (text-slate-400 now passes 3.5:1).
// Extra hues (indigo/purple/fuchsia/cyan/pink) are aliased to the brand/semantic families so the UI uses
// ONE violet, ONE teal, green = positive, red = negative, amber = caution, blue = info.
const primary = {
  50: '#f4f2fe', 100: '#e9e6fb', 200: '#d4cef6', 300: '#b4aaee', 400: '#8f82e4',
  500: '#7464db', 600: '#6250d6', 700: '#5140b8', 800: '#403393', 900: '#31286f',
};
const accent = {
  50: '#effcfa', 100: '#cbf7f0', 200: '#9aeee1', 300: '#5fdfcd', 400: '#2dc9b6',
  500: '#14b2a1', 600: '#0a8579', 700: '#0f766e', 800: '#115e59', 900: '#134e4a',
};
const neutral = {
  50: '#f7f7f5', 100: '#efeeeb', 200: '#e2e1dc', 300: '#cbcac4', 400: '#74736e',
  500: '#5d5c57', 600: '#4a4945', 700: '#3a3935', 800: '#2a2927', 900: '#161615', 950: '#0b0b0b',
};
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary,
        accent,
        slate: neutral,
        indigo: primary, purple: primary, violet: primary, fuchsia: primary,
        cyan: accent,
        // Text-safe greens/ambers: the stock emerald-600 / amber-600 are only ~3.4:1 on white
        emerald: { 600: '#047857', 700: '#065f46', 800: '#064e3b' },
        rose: { 600: '#be123c' },
        amber: { 600: '#b45309', 700: '#92400e', 800: '#78350f' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out',
        'slide-up': 'slideUp 0.5s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};