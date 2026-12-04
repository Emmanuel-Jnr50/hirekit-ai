import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#14150f',
          soft: '#4d5145',
          faint: '#666b5f',
        },
        silver: {
          50: '#f7f8f4',
          100: '#f1f2ec',
          200: '#e5e7df',
          300: '#d6d9ce',
          400: '#b9bdaf',
          500: '#9ba08f',
          600: '#7d8272',
        },
        volt: {
          50: '#fbffe1',
          100: '#f6ffc2',
          200: '#eeff8a',
          300: '#e5ff4f',
          400: '#d9ff1f',
          500: '#c2e800',
          600: '#9dbd00',
          700: '#5f7a00',
          800: '#4a5c00',
          900: '#2f3800',
        },
      },
      fontFamily: {
        sans: [
          'var(--font-sans)',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.5rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(20, 21, 15, 0.04), 0 16px 40px -20px rgba(20, 21, 15, 0.16)',
        float: '0 30px 70px -30px rgba(20, 21, 15, 0.4)',
        nav: '0 10px 30px -14px rgba(20, 21, 15, 0.22)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(-6px) rotate(-1.5deg)' },
          '50%': { transform: 'translateY(6px) rotate(-0.5deg)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 300ms ease-out both',
        'fade-up': 'fade-up 650ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'float-slow': 'float-slow 7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
