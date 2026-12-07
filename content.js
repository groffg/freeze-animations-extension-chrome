(() => {
  'use strict';
  const { isExempt, fetchAnimated } = HoldStill;
  const root = () => document.documentElement;

  const frozen = new Map();      // element -> {kind, release()}
  const allowed = new WeakSet(); // elements the user unfroze
  const overlays = new WeakMap(); // overlay canvas -> img
  const checked = new WeakMap(); // img -> src last checked
  const bgChecked = new WeakMap();
  const pausedAnimations = new WeakMap(); // element -> Set of animations
  const animatedUrls = new Map();
  let active = false;
  let pageAllowed = false;       // "unfreeze everything on this page"
  let topHost = location.hostname;
  let observer = null;
  let timer = null;
  let scanQueued = false;

  const alive = () => Boolean(chrome.runtime?.id);

  function animated(url) {
    if (!animatedUrls.has(url)) {
      const result = /^https?:/i.test(url)
        ? chrome.runtime.sendMessage({ type: 'animated', url })
        : fetchAnimated(url);
      animatedUrls.set(url, result.catch(() => false));
    }
    return animatedUrls.get(url);
  }

  const skip = (el) => !active || allowed.has(el) || frozen.has(el);

  function resume(el) {
    pausedAnimations.get(el)?.forEach((a) => a.playState === 'paused' && a.play());
    pausedAnimations.delete(el);
  }

  // Grays out a frozen element and returns a function that puts its colors back.
  function gray(el) {
    const previous = [el.style.getPropertyValue('filter'), el.style.getPropertyPriority('filter')];
    const own = getComputedStyle(el).filter;
    const value = own === 'none' ? 'grayscale(1)' : `${own} grayscale(1)`;
    const apply = () => el.style.setProperty('filter', value, 'important');
    apply();
    return {
      // The page may rewrite the style attribute.
      keep() {
        if (!el.style.getPropertyValue('filter').includes('grayscale(1)')) apply();
      },
      undo() {
        if (previous[0]) el.style.setProperty('filter', previous[0], previous[1]);
        else el.style.removeProperty('filter');
      }
    };
  }

  function add(el, kind, release) {
    // Images and backgrounds gray their still frame; canvases are handled in content.css.
    // A huge animated container is left alone so the whole page does not turn gray.
    const box = el.getBoundingClientRect();
    const tint = ['css', 'svg', 'video', 'marquee'].includes(kind) &&
      box.width * box.height <= innerWidth * innerHeight * 0.6 ? gray(el) : null;
    frozen.set(el, {
      kind,
      sync: tint?.keep,
      release(byUser) {
        tint?.undo();
        resume(el);
        release(byUser);
      }
    });
  }

  function unfreeze(el) {
    allowed.add(el);
    const entry = frozen.get(el);
    frozen.delete(el);
    entry?.release(true);
  }

  function releaseAll() {
    for (const [, entry] of frozen) entry.release();
    frozen.clear();
  }

  // ---- Images -------------------------------------------------------------

  function checkImage(img) {
    if (!active || allowed.has(img)) return;
    const src = img.currentSrc || img.src;
    if (!src || !img.complete || !img.naturalWidth) return;
    if (checked.get(img) === src) return;
    checked.set(img, src);
    animated(src).then((yes) => {
      if ((img.currentSrc || img.src) !== src) return;
      if (yes && !skip(img) && img.naturalWidth > 2) freezeImage(img);
      else if (!frozen.has(img)) img.setAttribute('data-hs-ok', '');
    });
  }

  // The still frame is a canvas laid over the hidden <img>, so page layout is untouched.
  // Drawing an animated image to a canvas yields its first frame.
  function freezeImage(img) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('data-hs-still', '');
    const src = img.currentSrc || img.src;
    const previous = [img.style.getPropertyValue('visibility'), img.style.getPropertyPriority('visibility')];
    let drawn = '';

    const sync = () => {
      if ((img.currentSrc || img.src) !== src) {
        // The page swapped the picture: start over.
        frozen.get(img)?.release();
        frozen.delete(img);
        checkImage(img);
        return;
      }
      if (!img.isConnected) return;
      if (canvas.previousSibling !== img) img.after(canvas);
      const style = getComputedStyle(img);
      const width = img.offsetWidth;
      const height = img.offsetHeight;
      canvas.style.cssText =
        'position:absolute!important;margin:0!important;padding:0!important;box-sizing:border-box!important;' +
        'min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;' +
        'visibility:visible!important;left:0;top:0;';
      canvas.style.filter = style.filter === 'none' ? 'grayscale(1)' : `${style.filter} grayscale(1)`;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      for (const prop of ['borderRadius', 'objectFit', 'objectPosition', 'zIndex', 'transform', 'opacity']) {
        canvas.style[prop] = style[prop];
      }
      const want = img.getBoundingClientRect();
      const got = canvas.getBoundingClientRect();
      canvas.style.left = want.left - got.left + 'px';
      canvas.style.top = want.top - got.top + 'px';
      const size = `${img.naturalWidth}x${img.naturalHeight}`;
      if (drawn !== size) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        drawn = size;
      }
    };

    const resize = new ResizeObserver(() => frozen.has(img) && sync());
    overlays.set(canvas, img);
    add(img, 'image', () => {
      resize.disconnect();
      canvas.remove();
      if (previous[0]) img.style.setProperty('visibility', previous[0], previous[1]);
      else img.style.removeProperty('visibility');
      img.setAttribute('data-hs-ok', '');
      checked.delete(img);
    });
    frozen.get(img).sync = () => {
      if (img.style.getPropertyValue('visibility') !== 'hidden') {
        img.style.setProperty('visibility', 'hidden', 'important');
      }
      sync();
    };
    img.setAttribute('data-hs-ok', '');
    frozen.get(img).sync();
    resize.observe(img);
  }

  // ---- CSS background images ---------------------------------------------

  // Only images the page itself may read (same origin or CORS) are converted, so that
  // freezing never exposes another site's pixels to the page.
  async function checkBackground(el) {
    if (skip(el) || bgChecked.has(el)) return;
    bgChecked.set(el, true);
    const value = getComputedStyle(el).backgroundImage;
    const match = /^url\("(.*)"\)$/.exec(value);
    if (!match || !/\.(gif|webp|apng|a?png|avif)([?#]|$)|^data:image\/(gif|webp|apng|png|avif)/i.test(match[1])) return;
    try {
      if (!(await animated(match[1]))) return;
      const bitmap = await createImageBitmap(await (await fetch(match[1])).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.filter = 'grayscale(1)';
      context.drawImage(bitmap, 0, 0);
      const still = canvas.toDataURL();
      if (skip(el)) return;
      const previous = [el.style.getPropertyValue('background-image'), el.style.getPropertyPriority('background-image')];
      el.style.setProperty('background-image', `url("${still}")`, 'important');
      const applied = el.style.getPropertyValue('background-image');
      add(el, 'background', () => {
        if (previous[0]) el.style.setProperty('background-image', previous[0], previous[1]);
        else el.style.removeProperty('background-image');
        bgChecked.delete(el);
      });
      frozen.get(el).sync = () => {
        if (el.style.getPropertyValue('background-image') === applied) return;
        // The page set a new picture: keep it and check it afresh.
        frozen.delete(el);
        bgChecked.delete(el);
      };
    } catch {
      // Not readable by this page: leave it as it is.
    }
  }

  // ---- CSS / Web Animations, SVG, <marquee>, GIF-style video --------------

  // Only endless animations. Pausing one-off transitions would leave content half shown.
  function checkAnimations(scope) {
    for (const animation of scope.getAnimations()) {
      const el = animation.effect?.target;
      if (!el || animation.playState !== 'running' || allowed.has(el)) continue;
      if (animation.effect.getComputedTiming().endTime !== Infinity) continue;
      animation.pause();
      if (!pausedAnimations.has(el)) pausedAnimations.set(el, new Set());
      pausedAnimations.get(el).add(animation);
      if (!frozen.has(el)) add(el, 'css', () => {});
    }
  }

  function checkSvg(svg) {
    if (skip(svg) || !svg.querySelector('animate, animateTransform, animateMotion, set')) return;
    svg.pauseAnimations();
    add(svg, 'svg', () => svg.unpauseAnimations());
  }

  function checkMarquee(el) {
    if (skip(el)) return;
    el.stop();
    add(el, 'marquee', () => el.start());
  }

  // Videos used like GIFs: silent, looping, no player controls. Everything else plays.
  const gifLike = (video) => video.muted && video.loop && !video.controls;

  function checkVideo(video) {
    if (!active || allowed.has(video) || !gifLike(video) || video.paused) return;
    video.pause();
    if (!frozen.has(video)) add(video, 'video', () => video.play().catch(() => {}));
  }

  // ---- Scanning -----------------------------------------------------------

  function scan(scope = document) {
    checkAnimations(scope);
    for (const el of scope.querySelectorAll('*')) {
      if (el.shadowRoot) scan(el.shadowRoot);
      const tag = el.localName;
      if (tag === 'img') checkImage(el);
      else if (tag === 'video') checkVideo(el);
      else if (tag === 'svg') checkSvg(el);
      else if (tag === 'marquee') checkMarquee(el);
      else if (tag === 'canvas') {
        if (el.hasAttribute('data-hs-canvas') && !skip(el)) {
          add(el, 'canvas', (byUser) => el.dispatchEvent(new CustomEvent(byUser ? 'holdstill-unfreeze' : 'holdstill-reset')));
        }
        continue;
      }
      checkBackground(el);
    }
  }

  function tick() {
    scanQueued = false;
    if (!active) return;
    if (!alive()) return stop();
    for (const [el, entry] of frozen) {
      if (!el.isConnected) {
        entry.release();
        frozen.delete(el);
      } else entry.sync?.();
    }
    scan();
  }

  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(tick, 200);
  }

  function start() {
    root().setAttribute('data-hs', 'on');
    if (active) return;
    active = true;
    observer = new MutationObserver((records) => {
      for (const r of records) {
        // Ignore the changes made by freezing itself.
        if (r.target.hasAttribute?.('data-hs-still')) continue;
        // Style churn is frequent: just mark the element for the next periodic scan.
        if (r.attributeName === 'class' || r.attributeName === 'style') bgChecked.delete(r.target);
        else queueScan();
      }
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset', 'class', 'style'] });
    timer = setInterval(tick, 1500);
    queueScan();
  }

  function stop() {
    root().setAttribute('data-hs', 'off');
    active = false;
    observer?.disconnect();
    clearInterval(timer);
    closeMenu();
    releaseAll();
    for (const canvas of document.querySelectorAll('canvas[data-hs-canvas]')) {
      canvas.dispatchEvent(new CustomEvent('holdstill-reset'));
    }
  }

  async function apply() {
    const { enabled = true, sites = {} } = await chrome.storage.sync.get(['enabled', 'sites']);
    // An exempt page exempts its frames; an exempt embed (a video player) is exempt anywhere.
    const exempt = isExempt(topHost, sites) || isExempt(location.hostname, sites);
    if (enabled && !exempt && !pageAllowed) start();
    else stop();
  }

  // Events that fire before or between scans.
  addEventListener('load', (e) => e.target.localName === 'img' && checkImage(e.target), true);
  for (const type of ['playing', 'animationstart']) {
    addEventListener(type, (e) => {
      if (!active) return;
      if (type === 'playing') checkVideo(e.target);
      else checkAnimations(document);
    }, true);
  }
  addEventListener('resize', queueScan);

  // ---- Click menu ---------------------------------------------------------

  let menu = null;

  function closeMenu() {
    menu?.remove();
    menu = null;
  }

  const CONTROLS = 'a[href], button, input, select, textarea, label, summary, [role="button"], [contenteditable]';

  function clickable(el, entry, target, rightClick) {
    const box = el.getBoundingClientRect();
    if (box.width < 24 || box.height < 24) return false;
    const media = ['image', 'video', 'canvas'].includes(entry.kind);
    // Animated decorations must not swallow clicks meant for the page.
    if (!media && box.width * box.height > innerWidth * innerHeight * 0.6) return false;
    if (rightClick) return true;
    // A button keeps its left click. Right-click still offers the menu.
    if (target.closest?.('button, input, select, textarea, summary, [role="button"], [onclick]')) return false;
    if (media) return true;
    const control = target.closest?.(CONTROLS);
    return !(control && el.contains(control)) && getComputedStyle(el).cursor !== 'pointer';
  }

  function frozenAt(event) {
    for (let el of document.elementsFromPoint(event.clientX, event.clientY)) {
      el = overlays.get(el) || el;
      for (let node = el; node; node = node.parentElement) {
        const entry = frozen.get(node);
        if (entry) return clickable(node, entry, event.target, event.type === 'contextmenu' || event.button === 2) ? node : null;
      }
      // Look through see-through layers only.
      const style = getComputedStyle(el);
      if (el.matches(CONTROLS + ', img, video, canvas, iframe') ||
          style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none') break;
    }
    return null;
  }

  function openMenu(target, x, y) {
    closeMenu();
    menu = document.createElement('div');
    menu.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;';
    const shadow = menu.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent =
      'div{font:13px system-ui,sans-serif;background:#fff;color:#1d1d1f;border:1px solid #c8c8cc;border-radius:8px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.2);padding:4px;min-width:210px}' +
      'button{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-radius:5px;padding:7px 10px;cursor:pointer}' +
      'button:hover,button:focus-visible{background:#e8eefc}' +
      'p{margin:4px 10px;font-size:11px;color:#6e6e73}' +
      '@media(prefers-color-scheme:dark){div{background:#2b2b2e;color:#f2f2f4;border-color:#48484c}button:hover,button:focus-visible{background:#3d4660}p{color:#a1a1a6}}';
    const panel = document.createElement('div');
    panel.setAttribute('role', 'menu');
    const item = (label, action) => {
      const button = document.createElement('button');
      button.setAttribute('role', 'menuitem');
      button.textContent = label;
      button.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        closeMenu();
        action();
      });
      panel.append(button);
    };
    item('▶ Unfreeze this', () => unfreeze(target));
    item('Unfreeze everything on this page', () => { pageAllowed = true; stop(); });
    if (topHost) {
      item(`Never freeze on ${topHost}`, async () => {
        const { sites = {} } = await chrome.storage.sync.get('sites');
        await chrome.storage.sync.set({ sites: { ...sites, [topHost]: true } });
      });
    }
    const link = target.closest('a[href]');
    if (link && /^https?:/i.test(link.href)) item('Open link', () => link.click());
    const hint = document.createElement('p');
    hint.textContent = 'Shift + right-click for the browser menu';
    panel.append(hint);
    shadow.append(style, panel);
    (document.fullscreenElement || root()).append(menu);
    const box = panel.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(x, innerWidth - box.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, innerHeight - box.height - 4)) + 'px';
    panel.querySelector('button').focus({ preventScroll: true });
  }

  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'contextmenu']) {
    addEventListener(type, (event) => {
      if (!active || !event.isTrusted) return;
      if (menu && event.target === menu) return;
      if (type === 'pointerdown' || type === 'contextmenu') closeMenu();
      // Modified and middle clicks keep their usual meaning.
      if (event.metaKey || event.ctrlKey && type !== 'contextmenu' || event.shiftKey || event.altKey || event.button === 1) return;
      const target = frozenAt(event);
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (type === 'click' || type === 'contextmenu') openMenu(target, event.clientX, event.clientY);
    }, true);
  }
  addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu(), true);
  addEventListener('scroll', closeMenu, { capture: true, passive: true });

  // ---- Settings and popup -------------------------------------------------

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (changes.enabled) pageAllowed = false;
    apply();
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.type === 'unfreezePage') {
      pageAllowed = true;
      stop();
    } else if (message.type === 'status' && window === top) {
      reply({ host: location.hostname, active, count: frozen.size });
    }
  });

  (async () => {
    if (window !== top) topHost = await chrome.runtime.sendMessage({ type: 'topHost' }).catch(() => topHost);
    await apply();
  })();
})();
