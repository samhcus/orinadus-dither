# Orinadus Dither

An interactive dither animation built from the two original Orinadus logo halves. The halves circulate, connect and settle while keeping their original silhouettes. The pointer and keyboard deform the nearby contour.

[View it on Samuel’s site](https://samhc.us/design#orinadus).

## Run the demo

Use Node.js 24.

```sh
npm ci
npm run dev
```

The demo includes pause/resume, light/dark backgrounds and an ink color control. It runs locally with the included assets. No credentials or external content service is needed.

```sh
npm run build
npm run preview
```

`dist/` contains the reusable component, stylesheet and TypeScript declarations. `demo-dist/` contains the standalone website. Its relative asset paths also work when served from a subdirectory.

## Use the component

Build a local package or install the `.tgz` from GitHub Releases:

```sh
npm run build
npm pack
npm install ./orinadus-dither-0.1.0.tgz
```

In your React app:

```tsx
import { OrinadusDither } from 'orinadus-dither';
import 'orinadus-dither/style.css';

export function Mark() {
  return (
    <div style={{ width: '100%', height: 320 }}>
      <OrinadusDither assetBase="/brand" />
    </div>
  );
}
```

Copy the three files in `public/brand/` to your app’s public `/brand/` directory. Set `assetBase` to a different public folder or URL when needed. Remote image hosts must allow anonymous CORS so the renderer can read their pixels. The logo assets are not automatically copied from `node_modules` by your framework.

The component is a client component and can be used from Next.js. Import the stylesheet from your app’s global entry or layout.

| Prop | Default | Behavior |
| --- | --- | --- |
| `className` | none | Styles the root. The root fills its parent. |
| `compact` | `false` | Decorative version for a small logo inside a link; no extra tab stop. |
| `paused` | `false` | Stops motion while keeping the current mark visible. |
| `assetBase` | `/brand` | Public folder containing the three logo PNGs. |

Set `--orinadus-ink` to change the ink color. The canvas background stays transparent. Give the parent a real width and height; a compact example uses a 48px square parent.

## Input and motion

- Move the pointer near a contour to pull it locally.
- Focus the larger mark and use arrow keys to steer it.
- Enter or Space triggers a brief pulse; Escape releases the pull.
- Touch keeps native vertical page scrolling available.
- Reduced motion displays a static idle mark and allows a brief explicit response.
- Rendering stops offscreen, in a hidden document or while paused.

The larger illustration should have a visible pause control, as the included demo does. Keep compact marks decorative when they sit inside a company link; do not create a nested button.

## Verify

```sh
npx playwright install chromium
npm run build
npm test
npm run check:package
```

The browser checks inspect actual canvas pixels, alpha/color integrity, source proportions, motion, pause/resume, reduced motion, pointer/keyboard/touch input, native scrolling, lifecycle stopping and the fallback. GitHub Actions runs the same production demo and package checks.

## Assets and license

The original logo PNGs remain unchanged. `assets-manifest.json` records their SHA-256 hashes. The opaque black backgrounds in the supplied halves are interpreted as luminance masks and are not displayed.

Code is MIT licensed. The Orinadus name and logo remain brand assets; see [NOTICE.md](NOTICE.md).
