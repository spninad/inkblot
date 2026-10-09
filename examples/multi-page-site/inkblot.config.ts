import { defineConfig } from 'inkblot/site';

export default defineConfig({
  title: 'Coffee Brewing Notes',
  description: 'Illustrative brewing reports with math, charts and interactive figures',
  theme: 'academic',
  themePicker: true,
  contentDir: 'content',
  outDir: 'dist',
  nav: [
    { title: 'Overview', href: '/' },
    { title: 'Pour-Over', href: '/studies/pour-over' },
    { title: 'Water', href: '/studies/water' },
    { title: 'Grind', href: '/studies/study-1' },
    { title: 'Benchmarks', href: '/benchmarks' },
  ],
  sidebar: 'auto',
  footer: {
    copyright: '© 2026 The Example Coffee Club. Compiled with Inkblot.',
  },
});
