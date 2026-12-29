/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f0f5f9',
          100: '#dce7f0',
          500: '#1b5a8a',
          600: '#144972',
          700: '#0f3a5c',
          800: '#0f2942',
          900: '#0a1c2e',
        }
      },
      fontFamily: {
        arabic: ['"Readex Pro"', 'Cairo', 'Segoe UI', 'Tahoma', 'Arial', 'sans-serif']
      }
    },
  },
  plugins: [],
}
