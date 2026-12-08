import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => {
  // Vite derives `import.meta.env.PROD` and the React production transform
  // from NODE_ENV. Some build environments leave it unset or set it to
  // "development", which ships the React development bundle and compiles the
  // app to call localhost. Force a genuine production build.
  if (command === 'build' && process.env.NODE_ENV !== 'production') {
    process.env.NODE_ENV = 'production';
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
    },
  };
});
