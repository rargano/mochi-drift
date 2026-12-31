import { defineConfig } from 'vite';
export default defineConfig({
  server: { host: '0.0.0.0', proxy: {
    '/socket.io': { target: 'http://127.0.0.1:3001', ws: true },
    '/api': { target: 'http://127.0.0.1:3001' },
  } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/socket.io-client/') || id.includes('/node_modules/engine.io-client/') || id.includes('/node_modules/@socket.io/')) return 'network';
        },
      },
    },
  },
});
