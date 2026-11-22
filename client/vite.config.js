import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// VITE_API / VITE_PORT let test runs point the website at a different API / port without editing this file.
export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.VITE_PORT) || 3000,
    strictPort: Boolean(process.env.VITE_PORT),
    proxy: { '/api': process.env.VITE_API || 'http://localhost:5000' },
  },
});
