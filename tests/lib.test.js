const test = require('node:test');
const assert = require('node:assert');
const { isAnimated, isExempt, readImage, isPrivateHost, imageUrlFor } = require('../lib.js');

const gif = (frames) => {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  return Uint8Array.from([...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    ...Array(frames).fill(frame).flat(), 0x3b]);
};
const chunk = (type, n) => [0, 0, 0, n, ...Buffer.from(type), ...Array(n + 4).fill(0)];
const png = (...chunks) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunks.flat()]);
const webp = (flags) => Uint8Array.from([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8X'), 10, 0, 0, 0, flags, 0, 0, 0]);

test('image formats', () => {
  assert.equal(isAnimated(gif(1)), false);
  assert.equal(isAnimated(gif(2)), true);
  assert.equal(isAnimated(png(chunk('IHDR', 13), chunk('IDAT', 4))), false);
  assert.equal(isAnimated(png(chunk('IHDR', 13), chunk('acTL', 8), chunk('IDAT', 4))), true);
  assert.equal(isAnimated(webp(0)), false);
  assert.equal(isAnimated(webp(2)), true);
  assert.equal(isAnimated(Buffer.from('<svg xmlns="x"><circle><animate/></circle></svg>')), true);
  assert.equal(isAnimated(Buffer.from('<svg xmlns="x"><circle/></svg>')), false);
});

test('exemptions', () => {
  assert.equal(isExempt('www.youtube.com'), true);
  assert.equal(isExempt('notyoutube.com'), false);
  assert.equal(isExempt('www.youtube.com', { 'www.youtube.com': false }), false);
  assert.equal(isExempt('a.example.com', { 'example.com': true }), true);
});

test('private hosts', () => {
  const host = (url) => new URL(url).hostname;
  for (const url of [
    'http://localhost/', 'http://LOCALHOST./', 'http://app.localhost/', 'http://printer.local/',
    'http://router/', 'http://nas.home.arpa/', 'http://127.0.0.1/', 'http://127.1/', 'http://0x7f.0.0.1/',
    'http://2130706433/', 'http://0.0.0.0/', 'http://10.1.2.3/', 'http://172.16.0.1/', 'http://172.31.255.255/',
    'http://192.168.1.1/', 'http://169.254.169.254/', 'http://100.64.0.1/', 'http://224.0.0.1/',
    'http://[::1]/', 'http://[::]/', 'http://[fe80::1]/', 'http://[fd00::1]/', 'http://[fc00::1]/',
    'http://[::ffff:127.0.0.1]/', 'http://[::ffff:192.168.0.1]/', 'http://[64:ff9b::10.0.0.1]/',
    'http://[2002:c0a8:0101::1]/', 'http://[ff02::1]/', 'http://[fec0::1]/'
  ]) assert.equal(isPrivateHost(host(url)), true, url);
  for (const url of [
    'https://example.com/', 'https://media.giphy.com/', 'http://8.8.8.8/', 'http://172.32.0.1/',
    'http://100.128.0.1/', 'http://192.169.0.1/', 'http://[2606:4700::1111]/', 'http://[::ffff:8.8.8.8]/',
    'http://localhost.example.com/', 'http://local.example/'
  ]) assert.equal(isPrivateHost(host(url)), false, url);
  assert.equal(isPrivateHost(''), false);
  assert.equal(isPrivateHost('[zz::1]'), true); // unreadable addresses count as private
});

test('which image URLs the service worker may fetch', () => {
  assert.equal(imageUrlFor('https://cdn.example.com/a.gif', 'https://news.example/'), 'https://cdn.example.com/a.gif');
  assert.equal(imageUrlFor('http://192.168.0.1/a.gif', 'https://news.example/'), null);
  assert.equal(imageUrlFor('http://localhost:8080/a.gif', 'https://news.example/'), null);
  assert.equal(imageUrlFor('http://[::1]/a.gif', undefined), null);
  assert.equal(imageUrlFor('http://localhost:8080/a.gif', 'about:blank'), null);
  // A page served from the local network may check its own images.
  assert.equal(imageUrlFor('http://localhost:8080/a.gif', 'http://localhost:3000'), 'http://localhost:8080/a.gif');
  assert.equal(imageUrlFor('http://10.0.0.5/a.gif', 'http://192.168.1.2/'), 'http://10.0.0.5/a.gif');
  assert.equal(imageUrlFor('file:///etc/passwd', 'https://news.example/'), null);
  assert.equal(imageUrlFor('data:image/gif;base64,R0lGOD', 'https://news.example/'), null);
  assert.equal(imageUrlFor('not a url', 'https://news.example/'), null);
});

test('readImage', async () => {
  const body = (bytes, size = 7) => new Response(new ReadableStream({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
      controller.close();
    }
  }));
  const moving = gif(3);
  assert.equal((await readImage(body(gif(1)))).animated, false);
  assert.equal((await readImage(body(moving))).animated, true);
  // Asked for the whole file, it keeps reading after the answer is known.
  const whole = await readImage(body(moving, 4), true);
  assert.deepEqual([whole.animated, Buffer.from(whole.bytes)], [true, Buffer.from(moving)]);
  assert.deepEqual(await readImage(new Response(null, { status: 404 })), { animated: false, bytes: null });
});
