import './map-fetch.mjs';
import app from '../../.open-next/worker.js';
export * from '../../.open-next/worker.js';

export default {
  async fetch(request, env, ctx) {
    // Capture the seed timestamps of the actual R2 objects for this build.
    const url = new URL(request.url);
    if (url.pathname === '/__fixture/seed' && url.hostname === '127.0.0.1') {
      const id = url.searchParams.get('build');
      const { objects } = await env.NEXT_INC_CACHE_R2_BUCKET.list({ prefix: 'incremental-cache/' + id + '/' });
      return Response.json(objects.filter(o => o.key.endsWith('.cache')).map(o => o.uploaded.getTime()));
    }
    return app.fetch(request, env, ctx);
  },
};
