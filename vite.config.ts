import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'react-vendor';
            if (id.includes('lucide-react')) return 'lucide-icons';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'pdf-export';
            if (id.includes('crypto-js') || id.includes('zustand')) return 'app-libs';
            return undefined;
          }
          if (id.includes('/src/core/tavern/')) return 'tavern-core';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    // Ark Agent Plan does not allow the Authorization header in browser preflight.
    // Keep this proxy narrowly scoped to the documented official endpoint.
    proxy: {
      '/__ycy_ark_agent_plan_proxy': {
        target: 'https://ark.cn-beijing.volces.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__ycy_ark_agent_plan_proxy/, ''),
      },
      '/__ycy_volc_tts_proxy': {
        target: 'https://openspeech.bytedance.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__ycy_volc_tts_proxy/, ''),
      },
      '/__ycy_comfyui_proxy': {
        target: 'http://127.0.0.1:8188',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/__ycy_comfyui_proxy/, ''),
      },
    },
    watch: {
      ignored: ['**/android/**', '**/*.apk'],
    },
  }
});
