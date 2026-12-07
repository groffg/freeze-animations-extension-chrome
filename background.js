importScripts('lib.js');

const cache = new Map();

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === 'animated') {
    // Only a yes/no goes back to the page, never image data.
    const url = String(message.url);
    if (!/^https?:/i.test(url)) return reply(false);
    if (!cache.has(url)) {
      if (cache.size > 2000) cache.clear();
      cache.set(url, HoldStill.fetchAnimated(url).catch(() => {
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
