/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        rp: {
          bg: '#090d14',
          surface: '#0f1623',
          panel: '#141d2e',
          border: '#1e293b',
          cyan: '#22d3ee',
          amber: '#f59e0b',
          red: '#ef4444',
          emerald: '#10b981',
        },
      },
    },
  },
  plugins: [],
};
