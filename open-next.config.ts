import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// The isolated candidate renders the catalog per request, with no ISR seed or shared state.
export default defineCloudflareConfig();
