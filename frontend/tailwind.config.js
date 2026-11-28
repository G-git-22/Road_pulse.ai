/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        rp: {
          bg: '#070a10',
          surface: '#0d131d',
          panel: '#121a28',
          border: '#1e293b',
          cyan: '#22d3ee',
          ice: '#7dd3fc',
          amber: '#f59e0b',
          red: '#ef4444',
          emerald: '#10b981',
        },
      },
    },
  },
  plugins: [],
};
