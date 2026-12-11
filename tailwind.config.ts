import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 900: '#0A1B3D', 800: '#102A5C', 700: '#183A7A' },
        brand: { DEFAULT: '#1F6FEB', dark: '#1859BF', light: '#E8F0FD' },
        paper: '#F3F5F9',
        ok: '#1E9E5A',
        warn: '#E09A12',
        bad: '#D13B3B'
      },
      fontFamily: { sans: ['Segoe UI', 'system-ui', 'Helvetica Neue', 'Arial', 'sans-serif'] }
    }
  },
  plugins: []
};
export default config;
