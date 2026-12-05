import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // Forward /api to Express so the session cookie stays same-origin in development.
    proxy: { '/api': { target: 'http://localhost:5000', changeOrigin: false } },
  },
  preview: {
    host:'127.0.0.1', port:4188, strictPort:true,
    proxy:{ '/api':{ target:process.env.E2E_API_ORIGIN || 'http://127.0.0.1:5000', changeOrigin:false } },
  },
});
