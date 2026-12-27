import assert from 'node:assert/strict';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const enabled = process.argv[2] === 'provider';
const directory = process.argv[3];
const mock = 'http://127.0.0.1:46123';
const local = (url, method = 'GET') => fetch(url, {
  redirect: 'error', method, signal: AbortSignal.timeout(15000),
});
const calls = async () => (await (await local(mock + '/metrics')).json()).maps;

function verifyPixels(rgb, height, mapped) {
  const pixel = (x, y) => rgb.readUIntBE((1200 * y + x) * 3, 3);
  const y = height / 2;
  if (mapped) {
    // Both sides of the coast, center of the pin, red rim and lower tip.
    for (const [x, row, color] of [[75, y, 0x69cf72], [1080, y, 0x00badb],
      [600, y, 0xffffff], [625, y, 0xef2852], [600, y + 50, 0xef2852]]) {
      assert.equal(pixel(x, row), color, 'wrong fixture pixel at ' + [x, row]);
    }
    assert.equal(pixel(1080, height - 5), 0x00badb);
  } else {
    assert.equal(pixel(75, 10), 0x1a1a2e);
    assert.equal(pixel(1080, 10), 0x1a1a2e);
  }

  // Reject a blank or generic fallback card even if its dimensions are correct.
  let text = 0;
  let badge = 0;
  let signature = 0;
  for (let row = 0; row < 630; row += 2) {
    for (let x = 0; x < 1200; x += 2) {
      const value = pixel(x, row);
      if (value === 0x00badb || value === 0x69cf72) signature++;
      if (row < (mapped ? height : 0)) continue;
      if (value === 0xffffff) text++;
      if (value === 0x7c3aed) badge++;
    }
  }
  assert(text > 150 && badge > 300, 'missing label or app badge');
  if (!mapped) assert.equal(signature, 0, 'map leaked into the fallback');
}

for (const port of [46124, 46125]) {
  for (const [route, height] of [['event/sample', 240], ['earthquake/muestra-1', 400]]) {
    const file = directory + '/' + port + '-' + height;
    for (const mode of enabled ? ['ok', 'error'] : ['absent']) {
      if (enabled) assert.equal(await (await local(mock + '/provider/' + mode, 'POST')).json(), mode);
      const before = (await calls()).length;
      const res = await local('http://127.0.0.1:' + port + '/api/og/' + route + '?fixture=' + mode);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /^image\/png/);
      const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
        .flatten({ background: '#000' }).raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height, info.channels], [1200, 630, 3]);
      assert.deepEqual((await calls()).slice(before), enabled ? [[mode, height]] : []);
      verifyPixels(data, height, mode === 'ok');
      if (mode === 'error') await writeFile(file, data);
      if (mode === 'absent') {
        assert(data.equals(await readFile(file)), '503 and absent-token pixels differ');
        await unlink(file);
      }
      console.log('PASS OG pixels', port, route, mode);
    }
  }
}
