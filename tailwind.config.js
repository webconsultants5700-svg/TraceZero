/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        abyss: '#04060d',
        ink: '#050810',
        surface: 'rgb(var(--tz-surface) / <alpha-value>)',
        raised: 'rgb(var(--tz-raised) / <alpha-value>)',
        edge: 'rgb(var(--tz-edge) / <alpha-value>)',
        code: 'rgb(var(--tz-code) / <alpha-value>)',
        'txt': 'rgb(var(--tz-txt) / <alpha-value>)',
        'txt-soft': 'rgb(var(--tz-txt-soft) / <alpha-value>)',
        'txt-faint': 'rgb(var(--tz-txt-faint) / <alpha-value>)',
        cyan: { 400: '#22d3ee', 500: '#06b6d4' },
        azure: { 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb' },
        violet: { 400: '#8b5cf6', 500: '#7c3aed' },
        risk: {
          low: '#34d399',
          moderate: '#fbbf24',
          high: '#fb923c',
          critical: '#fb7185',
        },
      },
      fontFamily: {
        sans: ['Inter var', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['JetBrains Mono', 'SFMono-Regular', 'ui-monospace', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.04em' }],
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 18px 40px -24px rgba(0,0,0,0.9)',
        glow: '0 0 0 1px rgba(34,211,238,0.25), 0 12px 40px -12px rgba(34,211,238,0.35)',
        lift: '0 24px 60px -30px rgba(2,6,23,0.95)',
      },
      backgroundImage: {
        'grid-faint': 'linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)',
      },
      keyframes: {
        'pulse-soft': {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'rise-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-soft': 'pulse-soft 3.2s ease-in-out infinite',
        shimmer: 'shimmer 2.2s linear infinite',
        'rise-in': 'rise-in 0.45s cubic-bezier(0.22,1,0.36,1) both',
      },
      transitionTimingFunction: {
        premium: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
