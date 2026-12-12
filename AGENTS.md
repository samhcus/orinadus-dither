# Orinadus Dither

This is a standalone React component and demo. Keep it independent of Next.js and the private personal-site repository. Renderer source and CSS should stay identical to the implementation used on samhc.us; `assetBase` controls public asset paths. Preserve the original logo PNG bytes and assets-manifest.json hashes.

Run `npm run build`, `npm test` and `npm run check:package`. Browser tests need `npx playwright install chromium` once locally. Test actual painted frames, static reduced motion, bounded explicit responses, pause/resume, offscreen stopping, keyboard/touch and native vertical scrolling. Keep controls accessible and never expose the black source-image rectangles.

Publish code and tested artifacts to GitHub when requested. npm registry publication is a separate action. No credentials or environment files are needed.
