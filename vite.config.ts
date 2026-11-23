import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Un unico file HTML autosufficiente: si apre da disco e si pubblica come pagina.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { target: 'es2022' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
