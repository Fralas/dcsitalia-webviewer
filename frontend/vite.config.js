import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const backendProxy = {
  target: 'http://127.0.0.1:3001',
  changeOrigin: true,
  timeout: 30000,
  proxyTimeout: 30000,
  configure(proxy) {
    proxy.on('error', (_err, _req, res) => {
      if (!res || res.headersSent || typeof res.writeHead !== 'function') return;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Backend not ready' }));
    });
  },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Code shared with the backend (DTC editor engine).
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  assetsInclude: ['**/*.glb', '**/*.gltf'],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    fs: {
      // Allow the dev server to serve ../shared (imported through @shared).
      allow: [__dirname, path.resolve(__dirname, '../shared')],
    },
    allowedHosts: [
      'warehouse.dcs-italia.it',
      '.dcs-italia.it',
    ],
    watch: {
      // The backend (luaZoneSync) rewrites this data file every ~30s with live
      // frontline zones. It lives in src/ only as a build-time bootstrap default;
      // the running app gets live zones from the /api/frontline-zones endpoint.
      // If Vite watches it, each write triggers an HMR update that bubbles up to
      // a non-refreshable module (tacticalMaps.js -> App.jsx) and forces a full
      // page reload on every view. Ignore it to stop the periodic refresh.
      ignored: [
        '**/src/config/frontlineZones.json',
        path.resolve(__dirname, 'src/config/frontlineZones.json'),
      ],
    },
    proxy: {
      '/api': backendProxy,
      '/sfx': backendProxy,
      '/socket.io': {
        ...backendProxy,
        ws: true,
      },
    },
  },
});
