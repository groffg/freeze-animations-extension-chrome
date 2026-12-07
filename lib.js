// Shared by the service worker, content script, popup and tests.
(function (root) {
  'use strict';

  // Sites that are left alone unless the user turns freezing on for them.
  const DEFAULT_EXEMPT = [
    'youtube.com', 'youtube-nocookie.com', 'vimeo.com', 'twitch.tv', 'netflix.com',
    'hulu.com', 'disneyplus.com', 'primevideo.com', 'max.com', 'dailymotion.com',
    'tiktok.com', 'meet.google.com', 'zoom.us',
    // Canvas-based apps that redraw constantly while you work.
    'docs.google.com', 'maps.google.com', 'figma.com'
  ];

  const within = (host, domain) => host === domain || host.endsWith('.' + domain);

  // overrides: {domain: true (exempt) | false (freeze)}. The most specific entry wins.
  function isExempt(host, overrides = {}) {
    if (!host) return false;
    const parts = host.split('.');
    for (let i = 0; i < parts.length; i++) {
      const domain = parts.slice(i).join('.');
      if (Object.prototype.hasOwnProperty.call(overrides, domain)) return overrides[domain];
    }
    return DEFAULT_EXEMPT.some((d) => within(host, d));
  }

  const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
  const u32 = (b, at) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

  function gifAnimated(b) {
    let at = 13;
    if (b[10] & 0x80) at += 3 * (2 << (b[10] & 7));
    let frames = 0;
    const skipSubBlocks = () => {
      while (at < b.length && b[at] !== 0) at += b[at] + 1;
      at++;
    };
    while (at < b.length) {
      const block = b[at++];
      if (block === 0x21) {
        at++;
        skipSubBlocks();
      } else if (block === 0x2c) {
        if (++frames > 1) return true;
        const flags = b[at + 8];
        at += 9;
        if (flags & 0x80) at += 3 * (2 << (flags & 7));
        at++;
        skipSubBlocks();
      } else break;
    }
    return false;
  }

  // Takes the file's bytes (a truncated file is fine) and says whether it moves.
  function isAnimated(b) {
    if (b.length < 16) return false;
    if (ascii(b, 0, 3) === 'GIF') return gifAnimated(b);
    if (u32(b, 0) === 0x89504e47) {
      // APNG: an acTL chunk appears before the image data.
      for (let at = 8; at + 8 <= b.length; at += u32(b, at) + 12) {
        const type = ascii(b, at + 4, 4);
        if (type === 'acTL') return true;
        if (type === 'IDAT') return false;
      }
      return false;
    }
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
      return ascii(b, 12, 4) === 'VP8X' && (b[20] & 0x02) !== 0;
    }
    if (ascii(b, 4, 4) === 'ftyp') {
      return ascii(b, 8, Math.min(u32(b, 0), 64) - 8).includes('avis');
    }
    const text = new TextDecoder().decode(b);
    return /<svg[\s>]/i.test(text) &&
      /<(animate|animateTransform|animateMotion|set)[\s/>]|@keyframes/i.test(text);
  }

  // True once more bytes cannot change a "not animated" answer.
  function isStill(b) {
    if (b[0] === 0xff && b[1] === 0xd8) return true; // JPEG
    if (ascii(b, 0, 4) === 'RIFF' || ascii(b, 4, 4) === 'ftyp') return b.length >= 64;
    if (u32(b, 0) === 0x89504e47) {
      for (let at = 8; at + 8 <= b.length; at += u32(b, at) + 12) {
        if (ascii(b, at + 4, 4) === 'IDAT') return true;
      }
    }
    return false;
  }

  const MAX_BYTES = 4 * 1024 * 1024;

  // Reads only as much of the file as needed, up to MAX_BYTES.
  async function fetchAnimated(url) {
    const response = await fetch(url, { cache: 'force-cache' });
    if (!response.ok || !response.body) return false;
    const reader = response.body.getReader();
    let bytes = new Uint8Array(0);
    let next = 1;
    for (;;) {
      const { done, value } = await reader.read();
      if (value) {
        const joined = new Uint8Array(bytes.length + value.length);
        joined.set(bytes);
        joined.set(value, bytes.length);
        bytes = joined;
      }
      const full = done || bytes.length >= MAX_BYTES;
      if (full || (bytes.length >= next && bytes.length >= 64)) {
        const animated = isAnimated(bytes);
        if (animated || full || isStill(bytes)) {
          reader.cancel().catch(() => {});
          return animated;
        }
        next = Math.max(64 * 1024, bytes.length * 4);
      }
    }
  }

  const api = { DEFAULT_EXEMPT, isExempt, isAnimated, fetchAnimated };
  if (typeof module !== 'undefined') module.exports = api;
  else root.HoldStill = api;
})(globalThis);
