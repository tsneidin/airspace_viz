import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/vfrmap': {
        target: 'http://vfrmap.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/vfrmap/, ''),
      },
    },
  },
  build: {
    target: 'esnext',
  },
});
