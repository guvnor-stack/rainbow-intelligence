/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        ink: {
          950: '#06080f',
          900: '#0c1220',
          850: '#101829',
          800: '#152035',
          700: '#1d2b44',
          600: '#273856',
        },
      },
    },
  },
  plugins: [],
};
