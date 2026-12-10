/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        oled: { bg: '#000000', panel: '#0b0f14', card: '#111827', edge: '#1f2937' },
        berry: { DEFAULT: '#6d5bd0', light: '#8b7ce8', dark: '#4a3a9e' },
        fret: {
          green: '#3ddc84', red: '#ff4d4d', yellow: '#ffd23d',
          blue: '#4da6ff', orange: '#ff9a3d',
        },
      },
      fontFamily: { display: ['"Segoe UI"', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
