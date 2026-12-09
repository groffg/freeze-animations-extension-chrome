# Chrome Web Store Listing — Freeze Annoying Website Animations Until Clicked

> Last Updated: 2026-12-08

## Store Listing

**Extension Name** [REQUIRED]
Freeze Annoying Website Animations Until Clicked

**Short Description** [REQUIRED]
Freezes GIFs, animations and videos until you click. Popular video sites keep playing, and you can exempt any site.

**Detailed Description** [REQUIRED]
Freeze Annoying Website Animations Until Clicked keeps web pages quiet. Animated GIFs, looping effects and other moving imagery stay frozen, shown in grayscale, until you want them.

Click or right-click a frozen item to unfreeze it, unfreeze the whole page, or never freeze that site.
Covers animated images, endless CSS animations, SVG animation, redrawing canvases and video.
Videos are paused too, with their own on/off setting for all sites or one site. A video you start yourself keeps playing, and popular video sites are left alone by default.

Some animations cannot be detected, such as those a script builds by moving page elements around.

PRIVACY: Freeze Annoying Website Animations Until Clicked collects no data. To check whether an image is animated it re-requests that image from the site hosting it, without your cookies, and never requests addresses on your own computer or local network for a page that is not itself served from there. Your settings are saved in your own Chrome profile.

**Category** [REQUIRED]
Accessibility

**Single Purpose** [REQUIRED]
Freezes animations and video on web pages until the user chooses to play them.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | icon128.png |
| Screenshot 1 [REQUIRED] | 1280×800 | ✅ Ready | store-assets/screenshot-1-frozen-gray.png |
| Screenshot 2 [RECOMMENDED] | 1280×800 | ✅ Ready | store-assets/screenshot-2-click-menu.png |
| Screenshot 3 [RECOMMENDED] | 1280×800 | ✅ Ready | store-assets/screenshot-3-settings.png |
| Small Promo Tile [RECOMMENDED] | 440×280 | ✅ Ready | store-assets/promo-tile-440x280.png |

Regenerate with store-assets/src/render.js.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| storage | permissions | Saves the animation and video on/off settings and the user's per-site choices. |
| `<all_urls>` | host_permissions and content_scripts matches | Animations must be frozen on page load on any site. Host access also lets the service worker re-read an `<img>` file to see whether it is animated, including images hosted on other domains. That request carries no cookies, does not follow redirects and is refused for localhost, private IP ranges and .local names unless the page is itself on such a host. Only a yes/no result is returned to the page. CSS background images are checked with the page's own request instead. |

**Remote code:** None.

## Privacy & Data Use

**Does the extension collect user data?** No. Page content is processed only on the device; see PRIVACY.md.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://github.com/groffg/freeze-animations-extension-chrome/blob/main/PRIVACY.md
<!-- Source: PRIVACY.md in this repo. The repo must be public before submitting. -->

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
Garrett M. Groff

**Contact Email** [REQUIRED]
garrett.m.groff@gmail.com

**Support URL / Email** [RECOMMENDED]
https://github.com/groffg/freeze-animations-extension-chrome/

**Homepage URL** [RECOMMENDED]
https://github.com/groffg/freeze-animations-extension-chrome/

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.1 | 2026-12-08 | Fix videos playing after scrolling with the spacebar or after clicking through to another page on sites such as Reddit; clicking a frozen video now always shows the menu, even under a player's own controls | Draft |
| 1.0.0 | 2026-12-07 | Initial release, with separate settings for animations and video. Before submission: image checks no longer send cookies, follow redirects or reach local-network addresses from public pages; CSS backgrounds are checked with the page's own request | Draft |

## Review Notes

### Known Issues / Limitations
See README.md "Known limits". Check the name is available before submitting.

### Rejection History
None yet.
