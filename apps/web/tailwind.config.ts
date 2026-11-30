import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          900: '#111827',
          800: '#172554',
          700: '#24418C',
        },
        primary: {
          DEFAULT: '#4E6BFF',
          hover: '#3F5FE0',
          light: '#EEF2FF',
        },
        surface: {
          bg: '#F5F7FC',
          card: '#FFFFFF',
          border: '#EAEFF8',
        },
        status: {
          success: '#10B981',
          warning: '#F59E0B',
          danger: '#F43F5E',
          purple: '#8B5CF6',
          pink: '#F43F5E',
          blue: '#4E6BFF',
        },
      },
    },
  },
  plugins: [],
};

export default config;
