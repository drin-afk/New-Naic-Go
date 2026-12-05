/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        maroon: { DEFAULT: '#800020', 50: '#FBF1F4', 100: '#F3DFE5', 200: '#DFB3BF', 700: '#5C1025', 800: '#450C1C', 900: '#300813' },
        brand: { DEFAULT: '#800020', 50: '#FBF1F4', 100: '#F3DFE5', 600: '#800020', 700: '#5C1025' },
        accent: { DEFAULT: '#B42336', 50: '#FEF2F2' },
        warm: '#F8F9FA',
        ink: '#202124',
        muted: '#526176',
        success: { DEFAULT: '#1A6B47', 50: '#E9F5EF' },
        warning: { DEFAULT: '#D99A27', 50: '#FDF5E6', 700: '#8A5E0F' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(32,33,36,0.04)',
        lift: '0 6px 20px rgba(32,33,36,0.08)',
      },
      borderRadius: { xl2: '1.25rem' },
    },
  },
  plugins: [],
};
