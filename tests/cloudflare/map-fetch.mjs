// Loaded only by the two local runtime entry points. Never forward headers,
// query strings, tokens, or a provider URL to the network.
const original = globalThis.fetch.bind(globalThis);
async function localFetch(input, init) {
  const response = await original(input, { ...init, redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) throw new Error('Fixture redirect blocked');
  return response;
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input);
  if (url.origin === 'https://api.mapbox.com') {
    const size = url.pathname.match(/\/1200x(240|400)@2x$/);
    if (!size || !url.pathname.includes('/pin-l+ef4444(-99.7,16.4)/-99.7,16.4,6,0/')
      || url.searchParams.get('access_token') !== 'fixture-only') {
      throw new Error('Unexpected static map request');
    }
    return localFetch('http://127.0.0.1:46123/map/' + size[1]);
  }
  if (!['http://127.0.0.1:46123', 'http://127.0.0.1:46125'].includes(url.origin)) {
    throw new Error('External fetch disabled in fixture runtime');
  }
  return localFetch(input, init);
};
