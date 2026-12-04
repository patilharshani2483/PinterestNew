import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.API_PROXY ?? 'http://localhost:4100';
const PREVIEW_BOT_RE = /WhatsApp|facebookexternalhit|Facebot|meta-externalagent|MetaInspector|Twitterbot|TelegramBot|Slackbot|Discordbot|LinkedInBot|Applebot|vkShare|Embedly|Quora Link Preview/i;

const previewProxy = {
  target: api,
  xfwd: true,
  bypass: (req: { headers: Record<string, string | string[] | undefined>; url?: string }) => {
    const ua = String(req.headers['user-agent'] ?? '');
    if (PREVIEW_BOT_RE.test(ua)) return undefined;
    return req.url;
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } } },
  server: {
    port: 5180,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': api,
      '/uploads': api,
      '/pin': previewProxy,
      '/board': previewProxy,
      '/user': previewProxy,
    },
  },
});
