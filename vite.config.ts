import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// host:true lets a phone on the same Wi-Fi open the dev server
// (npm run dev, then visit http://<your-pc-ip>:5173 on the phone).
export default defineConfig({
  plugins: [react()],
  // Relative base so the production build works on GitHub Pages
  // (served from /<repo-name>/) as well as at a domain root.
  base: './',
  server: { host: true },
});
