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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('node_modules')) return undefined;
          if (
            normalized.includes('/jspdf') ||
            normalized.includes('/html2canvas') ||
            normalized.includes('/dompurify') ||
            normalized.includes('/canvg')
          ) {
            return 'vendor-pdf';
          }
          if (normalized.includes('/@tanstack/react-query')) {
            return 'vendor-query';
          }
          if (normalized.includes('/lucide-react')) {
            return 'vendor-icons';
          }
          if (
            normalized.includes('/react-router') ||
            normalized.includes('/react-dom/') ||
            normalized.includes('/react/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
