import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/get_token.php': {
        target: 'http://localhost/meet',
        changeOrigin: true
      }
    }
  }
});
