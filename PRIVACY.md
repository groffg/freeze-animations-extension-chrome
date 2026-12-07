# Freeze Annoying Website Animations Until Clicked Privacy Policy

Last updated: 2026-12-07

Freeze Annoying Website Animations Until Clicked does not collect, sell or share any user data, and has no servers, analytics or telemetry.

**What it reads.** On pages you visit it looks at images, videos, canvases and animations in order to freeze
them. To tell whether an image is animated, it requests that image's address again (Chrome may answer from its
cache) and inspects the file on your device. Nothing is sent anywhere else, and only a yes/no answer is used.

- Images in the page (`<img>`) are re-requested by the extension's service worker, **without cookies** and
  without following redirects. It does not request addresses on your own computer or local network (such as
  `localhost`, `127.0.0.1`, `192.168.x.x`, `10.x.x.x`, IPv6 local addresses or `.local` names) unless the page
  itself was loaded from one. This check looks at the address as written; a public-looking name that resolves to
  a local address is not detected.
- CSS background images are re-requested by the page's own content script, under the page's usual rules
  (including the page's cookies for its own site, and cross-site access only where that site allows it), so the
  extension learns nothing the page could not already read.

**What it changes.** It pauses or covers animated items and shows a small menu when you click one.

**What it stores.** Your two on/off settings (animations and videos) and the lists of sites you chose to freeze or not freeze. These use
Chrome sync storage, so Google syncs them between your own devices. Nothing else is stored.

Contact: garrett.m.groff@gmail.com
