/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#06080f',
          900: '#0a0e18',
          850: '#0e1420',
          800: '#121a2b',
          700: '#1a2438',
          600: '#243252',
          500: '#3b4d75',
        },
        signal: {
          red: '#ef4444',
          green: '#22c55e',
          blue: '#3b82f6',
        },
      },
      fontFamily: {
        display: ['Space Grotesk', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
