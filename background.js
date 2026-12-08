importScripts('lib.js');

const cache = new Map();

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Only this extension's own content scripts, running in a tab.
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  if (message.type === 'animated') {
    // Only a yes/no goes back to the page, never image data.
    const page = sender.origin && sender.origin !== 'null' ? sender.origin : sender.url;
    const url = HoldStill.imageUrlFor(String(message.url), page);
    if (!url) return reply(false);
    if (!cache.has(url)) {
      if (cache.size > 2000) cache.clear();
      // No cookies, and no redirects: a redirect could lead to a private address, and
      // its target cannot be seen before following it.
      const request = { cache: 'force-cache', credentials: 'omit', redirect: 'manual' };
      cache.set(url, HoldStill.fetchAnimated(url, request).catch(() => {
        cache.delete(url);
        return false;
      }));
    }
    cache.get(url).then(reply);
    return true;
  }
  if (message.type === 'topHost') {
    let host = '';
    try { host = new URL(sender.tab.url).hostname; } catch {}
    reply(host);
  }
});
