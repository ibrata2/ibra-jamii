import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('www/vendor', { recursive: true });
copyFileSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'www/vendor/pdf.worker.min.mjs');

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  outfile: 'www/app.js',
  minify: true,
  sourcemap: false,
  target: ['es2022', 'chrome100', 'safari16'],
  platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  logLevel: 'info',
  legalComments: 'none',
  alias: { stream: 'stream-browserify', events: 'events', util: 'util' },
  inject: ['scripts/shims.js'],
});
