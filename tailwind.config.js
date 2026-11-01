/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/**/*.{html,tsx,ts}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Noto Sans Myanmar"', 'sans-serif'] }
    }
  },
  plugins: []
}
