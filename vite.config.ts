import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { localApi } from './editor/server';

// Local-only editor. The public site (index.html, qr.html) is not built by Vite.
export default defineConfig({
  plugins: [preact(), localApi()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    open: process.env.NO_OPEN ? false : '/editor/',
    watch: {
      // Data and generated files must not trigger page reloads while editing.
      ignored: ['**/menu.json', '**/menu.backup.json', '**/out/**', '**/assets/uploads/**'],
    },
  },
});
