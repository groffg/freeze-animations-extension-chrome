# Freeze Annoying Website Animations Until Clicked

A Chrome extension that freezes animations on web pages until you ask for them.

Frozen items are shown in grayscale. Click (or right-click) one to unfreeze it, unfreeze the whole page, or never freeze that site.
Shift + right-click opens the normal browser menu.
Animated buttons keep their normal left click; right-click them to get the menu.

## What gets frozen
| Kind | How |
|---|---|
| Animated GIF, PNG, WebP, AVIF, SVG images | A still frame is laid over the image |
| Animated CSS background images | Only when the page itself may read the image (same site or CORS); checked with the page's own request |
| Endless CSS and Web Animations | Paused |
| Inline SVG animation, `<marquee>` | Paused |
| `<canvas>` that keeps redrawing (2D, WebGL) | Later drawing is ignored |
| Video, including silent looping "GIF videos" | Paused (its own setting) |

Videos and animations are switched separately, for all sites or one site at a time, from the toolbar popup.
A video you start yourself (clicking it, or pressing a play key while the player is focused) is left to play. Live streams such as
video calls are not frozen. YouTube, Netflix, Vimeo, Twitch and similar sites, plus Google Docs, Maps and
Figma, are left alone by default; change any site from the toolbar popup.

## Known limits
- Animation that a script produces by editing the page (including SVG-rendered Lottie) is not detected.
- Canvases drawn from a web worker (OffscreenCanvas) are not frozen.
- A canvas animates for about half a second before it freezes.
- An animated image may move briefly while it is being checked.
- One-off CSS animations and transitions are left to finish.
- To check an `<img>`, the service worker requests it again without cookies and without following redirects, so
  images that need a login or sit behind a redirect are not frozen. Images on `localhost`, private IP ranges and
  `.local` names are only checked when the page itself is on such a host.

## Install for development
`chrome://extensions` → Developer mode → Load unpacked → this folder.

## Test
`node --test tests/`
