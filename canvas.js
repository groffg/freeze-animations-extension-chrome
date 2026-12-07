// Runs in the page's own world: only here can <canvas> drawing calls be intercepted.
// A canvas that keeps redrawing gets its later draw calls ignored, so it holds the
// last frame while the page's script carries on.
(() => {
  'use strict';
  const FRAMES_BEFORE_FREEZE = 30;
  const states = new WeakMap();
  const raf = window.requestAnimationFrame.bind(window);
  let lastInput = -Infinity;

  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'scroll', 'resize']) {
    addEventListener(type, () => { lastInput = performance.now(); }, { capture: true, passive: true });
  }

  function stateOf(canvas) {
    let state = states.get(canvas);
    if (!state) {
      state = { frames: 0, last: 0, counted: false, frozen: false, allowed: false };
      states.set(canvas, state);
      // The content script asks for this by dispatching an event on the canvas.
      canvas.addEventListener('holdstill-unfreeze', () => {
        state.allowed = true;
        state.frozen = false;
        canvas.removeAttribute('data-hs-canvas');
      });
      // Freezing was switched off: forget, so it can freeze again later.
      canvas.addEventListener('holdstill-reset', () => {
        state.frozen = false;
        state.frames = 0;
        canvas.removeAttribute('data-hs-canvas');
      });
    }
    return state;
  }

  // True if this drawing call should be dropped.
  function blocked(canvas) {
    if (!(canvas instanceof HTMLCanvasElement) || !canvas.isConnected) return false;
    const root = document.documentElement;
    if (root.getAttribute('data-hs') !== 'on') return false;
    const state = stateOf(canvas);
    if (state.allowed) return false;
    if (state.frozen) {
      // Resizing wipes a canvas, so let it draw again before refreezing.
      if (state.size === `${canvas.width}x${canvas.height}`) return true;
      state.frozen = false;
      state.frames = 0;
      canvas.removeAttribute('data-hs-canvas');
    }
    if (state.counted) return false;
    state.counted = true;
    raf(() => { state.counted = false; });
    const now = performance.now();
    // Redraws that answer the user (scrolling, dragging) are not animation.
    if (now - lastInput < 300) return false;
    if (now - state.last > 500) state.frames = 0;
    state.last = now;
    if (++state.frames > FRAMES_BEFORE_FREEZE) {
      state.frozen = true;
      state.size = `${canvas.width}x${canvas.height}`;
      canvas.setAttribute('data-hs-canvas', '');
      return true;
    }
    return false;
  }

  function wrap(proto, names) {
    if (!proto) return;
    for (const name of names) {
      const original = proto[name];
      if (typeof original !== 'function') continue;
      proto[name] = new Proxy(original, {
        apply(target, self, args) {
          // A bound framebuffer means WebGL is drawing off screen, which is harmless.
          if (self && blocked(self.canvas) &&
              !(self.FRAMEBUFFER_BINDING && self.getParameter(self.FRAMEBUFFER_BINDING))) {
            return undefined;
          }
          return Reflect.apply(target, self, args);
        }
      });
    }
  }

  wrap(window.CanvasRenderingContext2D?.prototype,
    ['clearRect', 'fillRect', 'strokeRect', 'fill', 'stroke', 'fillText', 'strokeText', 'drawImage', 'putImageData', 'reset']);
  const gl = ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'blitFramebuffer'];
  wrap(window.WebGLRenderingContext?.prototype, gl);
  wrap(window.WebGL2RenderingContext?.prototype, gl);
  wrap(window.ImageBitmapRenderingContext?.prototype, ['transferFromImageBitmap']);
})();
