import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Dos páginas: el juego (index.html) y la maqueta visual en 3D (mockup.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        mockup: resolve(import.meta.dirname, 'mockup.html'),
      },
    },
  },
});
