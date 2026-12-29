import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const basicAuthCredentialsPlugin = {
  name: 'basic-auth-use-credentials',
  transformIndexHtml(html: string) {
    return html
      .replace(/ crossorigin(?= (?:src|href)="\/assets\/)/g, ' crossorigin="use-credentials"')
      .replace('<link rel="manifest"', '<link rel="manifest" crossorigin="use-credentials"');
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), basicAuthCredentialsPlugin],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3847',
      '/uploads': 'http://localhost:3847',
    },
  },
});
