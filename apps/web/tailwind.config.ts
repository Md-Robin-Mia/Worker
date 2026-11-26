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
          900: '#0F172A',
          800: '#1E1C58',
          700: '#2D2B75',
        },
        primary: {
          DEFAULT: '#4E6BFF',
          hover: '#3D5AF1',
          light: '#EDF2FF',
        },
        surface: {
          bg: '#F4F7FE',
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
