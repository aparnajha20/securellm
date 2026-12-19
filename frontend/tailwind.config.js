// Theme-dependent colors: the values for light and dark live in src/index.css.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const shades = (name, keys) => Object.fromEntries(keys.map((k) => [k, v(`${name}-${k}`)]));

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: shades('navy', [950, 900, 850, 800, 700, 600]),
        slate: shades('slate', [100, 200, 300, 400, 500, 600]),
        strong: v('strong'),
        'on-accent': v('on-accent'),
        accent: { DEFAULT: v('accent'), strong: v('accent-strong'), muted: '#0E7490' },
        sev: shades('sev', ['critical', 'high', 'medium', 'low', 'info', 'pass']),
        red: shades('red', [200, 300]),
        orange: shades('orange', [300]),
        yellow: shades('yellow', [200]),
        green: shades('green', [200, 300]),
        blue: shades('blue', [300]),
        cyan: shades('cyan', [100, 300]),
        amber: shades('amber', [100, 200]),
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'], mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'] },
    },
  },
  plugins: [],
};
