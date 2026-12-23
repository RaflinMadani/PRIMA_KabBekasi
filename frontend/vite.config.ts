import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Port tetap agar sesuai dengan CORS_ALLOWED_ORIGINS di backend.
    port: 5173,
    strictPort: true,
  },
});
