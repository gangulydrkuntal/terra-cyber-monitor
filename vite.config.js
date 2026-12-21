import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
// base './' so the site works from https://<user>.github.io/<repo>/
export default defineConfig({plugins: [react()], base: './', build: {chunkSizeWarningLimit: 3000}});
