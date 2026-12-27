/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/web/index.html', './src/web/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fff5f0',
          100: '#ffe6d9',
          200: '#ffcbb3',
          300: '#ffa37a',
          400: '#ff7043',
          500: '#f9531e',
          600: '#e03e12',
          700: '#b82f0f',
          800: '#922614',
          900: '#762314',
        },
      },
    },
  },
  plugins: [],
};

