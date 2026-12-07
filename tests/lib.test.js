const test = require('node:test');
const assert = require('node:assert');
const { isAnimated, isExempt } = require('../lib.js');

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
