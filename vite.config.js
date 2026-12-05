import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

const PACK = path.resolve(__dirname, 'pack');
const FONTS = path.resolve(__dirname, 'assets/fonts');
const TYPES = { '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.mov': 'video/quicktime', '.cube': 'text/plain', '.ttf': 'font/ttf', '.otf': 'font/otf' };

/** Dev only: serve the asset pack at /pack and the font library at /fonts so the browser preview matches Premiere. */
const servePack = () => ({
  name: 'sun-serve-pack',
  configureServer(server) {
    const serve = (mount, root) => server.middlewares.use(mount, (req, res, next) => {
      const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
      res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
      res.setHeader('Accept-Ranges', 'bytes');
      fs.createReadStream(file).pipe(res);
    });
    serve('/pack', PACK);
    serve('/fonts', FONTS);
  },
});

export default defineConfig({
  plugins: [react(), servePack()],
  root: 'src/ui',
  base: './',
  server: { port: 4317, strictPort: true },
  build: {
    outDir: path.resolve(__dirname, 'build/com.sun.plugin'),
    emptyOutDir: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/ui/src/main.jsx'),
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'sun-app.js',
        assetFileNames: (info) => {
          if (info.name && info.name.endsWith('.css')) return 'sun-app.css';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
});
