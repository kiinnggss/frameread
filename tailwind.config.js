/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Newsreader"', 'Georgia', 'Cambria', '"Times New Roman"', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        paper: {
          bg: 'var(--fr-bg)',
          surface: 'var(--fr-surface)',
          elevated: 'var(--fr-elevated)',
          ink: 'var(--fr-ink)',
          muted: 'var(--fr-muted)',
          hairline: 'var(--fr-hairline)',
          accent: 'var(--fr-accent)',
          accentInk: 'var(--fr-accent-ink)',
          accentSoft: 'var(--fr-accent-soft)',
        },
      },
      boxShadow: {
        editorial: '0 12px 36px -12px rgba(26, 25, 23, 0.14), 0 2px 6px -1px rgba(26, 25, 23, 0.06)',
        popover: '0 18px 48px -12px rgba(13, 13, 15, 0.24), 0 4px 14px -2px rgba(13, 13, 15, 0.10)',
        book: '0 14px 28px -10px rgba(26, 25, 23, 0.24), 0 2px 6px rgba(26, 25, 23, 0.12)',
      },
    },
  },
  plugins: [],
};
