// Regenerates the store images with the real extension. Needs puppeteer:
//   NODE_PATH=<folder with node_modules> node store-assets/src/render.js
const puppeteer = require('puppeteer');
const fs = require('fs');
const http = require('http');
const path = require('path');
const src = __dirname;
const out = path.join(src, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = http.createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    r.end(fs.readFileSync(path.join(src, 'demo.html')));
  }).listen(8810);
  const browser = await puppeteer.launch({
    pipe: true,
    enableExtensions: [path.join(src, '../..')],
    args: ['--host-resolver-rules=MAP example.com 127.0.0.1']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto('http://example.com:8810/');
  await wait(2500);
  const click = async (selector, x, y) => {
    const box = await (await page.$(selector)).boundingBox();
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    await wait(300);
  };
  // Screenshot 1: one picture unfrozen (in color), the rest gray.
  await click('#s0', 0.5, 0.5);
  await page.keyboard.press('Enter');
  await wait(500);
  await page.screenshot({ path: path.join(out, 'screenshot-1-frozen-gray.png') });
  // Screenshot 2: the click menu.
  await click('#s4', 0.55, 0.35);
  await page.screenshot({ path: path.join(out, 'screenshot-2-click-menu.png') });

  const worker = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const popup = await browser.newPage();
  await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  // Opened as a tab, the popup needs to be told which site it is for.
  await popup.evaluateOnNewDocument(() => {
    chrome.tabs.query = async () => [{ id: 0, url: 'https://example.com/' }];
  });
  await popup.setViewport({ width: 298, height: 302, deviceScaleFactor: 2 });
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  await wait(500);
  await popup.screenshot({ path: path.join(src, 'popup-capture.png') });

  const plain = await browser.newPage();
  for (const [file, width, height, name] of [
    ['frame.html', 1280, 800, 'screenshot-3-settings.png'],
    ['promo.html', 440, 280, 'promo-tile-440x280.png']
  ]) {
    await plain.setViewport({ width, height });
    await plain.goto('file://' + path.join(src, file));
    await plain.screenshot({ path: path.join(out, name) });
  }
  await browser.close();
  server.close();
})();
