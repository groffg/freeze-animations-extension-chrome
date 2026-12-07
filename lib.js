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

  // Reads a fetched image, up to MAX_BYTES, and says whether it moves. Stops as soon as the
  // answer is known, unless `whole` is set because the caller also wants to draw the picture.
  async function readImage(response, whole = false) {
    if (!response.ok || !response.body) return { animated: false, bytes: null };
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    let next = 1;
    let animated = false;
    const join = () => {
      const bytes = new Uint8Array(length);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      chunks.splice(0, chunks.length, bytes);
      return bytes;
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (value) {
        chunks.push(value);
        length += value.length;
      }
      const full = done || length >= MAX_BYTES;
      if (full || (!animated && length >= next && length >= 64)) {
        const bytes = join();
        animated = animated || isAnimated(bytes);
        if (full || (animated ? !whole : isStill(bytes))) {
          if (!done) reader.cancel().catch(() => {});
          return { animated, bytes };
        }
        next = Math.max(64 * 1024, length * 4);
      }
    }
  }

  async function fetchAnimated(url, init) {
    return (await readImage(await fetch(url, init))).animated;
  }

  // ---- Private network addresses ------------------------------------------

  function privateIPv4(a, b) {
    return a === 0 || a === 10 || a === 127 || a >= 224 ||   // this host, private, loopback, multicast, reserved
      (a === 100 && b >= 64 && b < 128) ||                    // carrier-grade NAT
      (a === 169 && b === 254) ||                             // link-local
      (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19));                  // benchmarking
  }

  // "1:2::3" -> eight 16-bit numbers, or null.
  function ipv6Groups(text) {
    let s = text.toLowerCase();
    const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
    if (v4) {
      const [a, b, c, d] = v4.slice(1).map(Number);
      if ([a, b, c, d].some((n) => n > 255)) return null;
      s = s.slice(0, v4.index) + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16);
    }
    const halves = s.split('::');
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(':') : [];
    const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
    if (fill < 0) return null;
    const groups = [...head, ...Array(fill).fill('0'), ...tail]
      .map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
    return groups.length === 8 && !groups.some(Number.isNaN) ? groups : null;
  }

  function privateIPv6(g) {
    const zero = (from, to) => g.slice(from, to).every((n) => n === 0);
    const embedded = (high) => privateIPv4(high >> 8, high & 0xff); // first 16 bits of an IPv4 address
    if (zero(0, 6)) return embedded(g[6]);                       // ::, ::1, ::a.b.c.d
    if (zero(0, 5) && g[5] === 0xffff) return embedded(g[6]);    // ::ffff:a.b.c.d
    if (g[0] === 0x64 && g[1] === 0xff9b) return g[2] !== 0 || embedded(g[6]); // NAT64
    if (g[0] === 0x2002) return embedded(g[1]);                  // 6to4
    return (g[0] & 0xfe00) === 0xfc00 ||   // unique local
      (g[0] & 0xff80) === 0xfe80 ||        // link-local and old site-local
      g[0] >= 0xff00;                      // multicast
  }

  // Takes a URL's hostname (new URL(...).hostname, which normalizes forms like 0x7f.1 to
  // 127.0.0.1) and says whether it names this machine or the local network. Only the name
  // itself is judged: a public-looking name may still resolve to a private address.
  function isPrivateHost(hostname) {
    const host = String(hostname || '').toLowerCase().replace(/\.+$/, '');
    if (!host) return false;
    if (host.startsWith('[') || host.includes(':')) {
      const groups = ipv6Groups(host.replace(/^\[|\]$/g, ''));
      return !groups || privateIPv6(groups);
    }
    const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
    if (v4) return privateIPv4(Number(v4[1]), Number(v4[2]));
    // Single-label names (localhost, intranet hosts) and local-only suffixes.
    return !host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
  }

  // The URL the service worker may fetch for a page at pageUrl, or null. A page may not use
  // the extension to reach the user's own machine or network unless it is served from there.
  function imageUrlFor(url, pageUrl) {
    let target;
    try {
      target = new URL(url);
    } catch {
      return null;
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (isPrivateHost(target.hostname)) {
      let page = '';
      try {
        page = new URL(pageUrl).hostname;
      } catch {}
      if (!isPrivateHost(page)) return null;
    }
    return target.href;
  }

  const api = { DEFAULT_EXEMPT, isExempt, isAnimated, readImage, fetchAnimated, isPrivateHost, imageUrlFor };
  if (typeof module !== 'undefined') module.exports = api;
  else root.HoldStill = api;
})(globalThis);
