import { fileURLToPath } from 'node:url';
import { API_BASE_PATH, DEFAULT_API_PORT } from '@library/shared';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  const { PORT } = loadEnv(mode, workspaceRoot, 'PORT');

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'library-content-security-policy',
        apply: 'build',
        transformIndexHtml() {
          return [
            {
              tag: 'meta',
              attrs: {
                'http-equiv': 'Content-Security-Policy',
                content:
                  "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-src 'none'",
              },
              injectTo: 'head-prepend',
            },
          ];
        },
      },
    ],
    optimizeDeps: { exclude: ['@library/shared'] },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        [API_BASE_PATH]: `http://127.0.0.1:${PORT || DEFAULT_API_PORT}`,
      },
    },
  };
});
