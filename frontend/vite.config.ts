/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Redirected, not proxied: Storybook's preview loads root-absolute Vite URLs that would hit this server instead.
const storybookUrl = 'http://localhost:6006';

function storybook(): Plugin {
  return {
    name: 'seadog-storybook',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/^\/storybook\/?(.*)$/);
        if (!match) return next();
        res.writeHead(302, { Location: `${storybookUrl}/${match[1]}` }).end();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), storybook()],
  test: { environment: 'jsdom', setupFiles: 'src/test-setup.ts' },
  server: {
    proxy: {
      '/api': {
        target: process.env.SERVER_HTTPS || process.env.SERVER_HTTP,
        changeOrigin: true,
        ws: true
      }
    }
  }
});
