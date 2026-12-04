import { httpServerHandler } from 'cloudflare:node';
import { createApp } from './app.js';
import { cleanUp } from './services/cleanupService.js';
import { renderPreviewHtml } from './services/linkPreview.js';

// Workers have no sockets: the port only links Express to the handler below.
const PORT = 8080;
createApp().listen(PORT);
const http = httpServerHandler({ port: PORT });

export default {
  async fetch(request, env, ctx) {
    const preview = await renderPreviewHtml(request, (env as { ASSETS?: Fetcher }).ASSETS);
    if (preview) return preview;
    return http.fetch!(request, env, ctx);
  },
  async scheduled() {
    await cleanUp();
  },
} satisfies ExportedHandler<Env>;
