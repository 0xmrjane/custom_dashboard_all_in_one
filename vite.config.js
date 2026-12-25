import mt5 from './mt5.mjs'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), mt5],
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
      '/binance-api': {
        target: 'https://data-api.binance.vision',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/binance-api/, ''),
      },
    },
  },
});
