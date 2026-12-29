import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import incrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import queue from '@opennextjs/cloudflare/overrides/queue/do-queue';

// No on-demand tags. Serialize time-based revalidation per cache key during bursts.
export default defineCloudflareConfig({ incrementalCache, queue });
