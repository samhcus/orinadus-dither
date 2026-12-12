"use client";

import { useEffect, useId, useRef } from "react";
import styles from "./orinadus-dither.module.css";

const BAYER = [0,48,12,60,3,51,15,63,32,16,44,28,35,19,47,31,8,56,4,52,11,59,7,55,40,24,36,20,43,27,39,23,2,50,14,62,1,49,13,61,34,18,46,30,33,17,45,29,10,58,6,54,9,57,5,53,42,26,38,22,41,25,37,21];
const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const smooth = (a: number, b: number, n: number) => {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
type Source = { image: HTMLImageElement; x: number; y: number; width: number; height: number };
const sourceCache = new Map<string, Promise<Source[]>>();

// Cache source crops across the homepage and Design. The originals are never modified.
function loadSources(assetBase: string) {
  const cached = sourceCache.get(assetBase);
  if (cached) return cached;
  const sourcesPromise = Promise.all(["left", "right"].map(side => new Promise<Source>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas unavailable");
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let x0 = canvas.width, y0 = canvas.height, x1 = -1, y1 = -1;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4;
          // White foreground on opaque black. Alpha is deliberately not the mask.
          if (data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722 > 128) {
            x0 = Math.min(x0, x); y0 = Math.min(y0, y);
            x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
        }
        if (x1 < x0) throw new Error("Empty source");
        resolve({ image, x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 });
      } catch (error) { reject(error); }
    };
    image.onerror = reject;
    image.src = `${assetBase}/orinadus-${side}-source.png`;
  })));
  sourceCache.set(assetBase,sourcesPromise);
  sourcesPromise.catch(() => sourceCache.delete(assetBase));
  return sourcesPromise;
}

/** Positive inside; cached until a real layout resize, never read back per frame. */
function distanceField(mask: Uint8Array, w: number, h: number) {
  const pass = (inside: boolean) => {
    const d = new Float32Array(mask.length);
    for (let i = 0; i < d.length; i++) d[i] = Boolean(mask[i]) === inside ? 0 : 1e4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) d[i] = Math.min(d[i], d[i - 1] + 1);
      if (y) {
        d[i] = Math.min(d[i], d[i - w] + 1);
        if (x) d[i] = Math.min(d[i], d[i - w - 1] + Math.SQRT2);
        if (x < w - 1) d[i] = Math.min(d[i], d[i - w + 1] + Math.SQRT2);
      }
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
      if (y < h - 1) {
        d[i] = Math.min(d[i], d[i + w] + 1);
        if (x) d[i] = Math.min(d[i], d[i + w - 1] + Math.SQRT2);
        if (x < w - 1) d[i] = Math.min(d[i], d[i + w + 1] + Math.SQRT2);
      }
    }
    return d;
  };
  const ink = pass(true), air = pass(false);
  for (let i = 0; i < ink.length; i++) air[i] -= ink[i];
  return air;
}

export type OrinadusDitherProps = { className?: string; compact?: boolean; paused?: boolean; assetBase?: string };

/** Source-faithful Orinadus halves with a fixed, binary Bayer raster. */
export function OrinadusDither({ className, compact = false, paused = false, assetBase = "/brand" }: OrinadusDitherProps) {
  const fallbackId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    pausedRef.current = paused;
    wakeRef.current();
  }, [paused]);

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!root || !canvas || !ctx) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = preference.matches;
    let disposed = false, visible = false, raf = 0, last = 0, time = 0;
    let width = 0, height = 0, glyphHeight = 1, top = 0, innerLeft = 0, innerRight = 0;
    let sources: Source[] = [], fields: Float32Array[] = [];
    let edges: Array<{ x: number; y: number }> = [];
    let buffer: ImageData;
    let ink = [180, 72, 22];
    let pulseStart = -1e6, interactionUntil = 0;
    let pointerDown: { x: number; y: number } | null = null;
    const pointer = { x: 0, y: 0, ax: 0, ay: 0, amount: 0, active: false };
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    const probeCtx = probe.getContext("2d", { willReadFrequently: true });

    function motionStatus() {
      root!.dataset.motion = !fields.length ? "loading" : pausedRef.current ? "paused"
        : !visible || document.hidden ? "offscreen" : reduced ? "reduced" : "running";
    }
    function wake() {
      motionStatus();
      if (!disposed && visible && !document.hidden && fields.length && !raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    }
    wakeRef.current = wake;
    function resolveInk() {
      if (probeCtx) {
        probeCtx.fillStyle = getComputedStyle(root!).color;
        probeCtx.fillRect(0, 0, 1, 1);
        const rgba = probeCtx.getImageData(0, 0, 1, 1).data;
        ink = [rgba[0], rgba[1], rgba[2]];
      }
      wake();
    }
    function resize() {
      if (!sources.length || !canvas!.clientWidth || !canvas!.clientHeight) return;
      // Equal physical pixel scale on both axes; hard upper bound of 40k cells.
      const cell = Math.max(compact ? .65 : 1.45, Math.sqrt(canvas!.clientWidth * canvas!.clientHeight / 39500));
      const w = Math.max(1, Math.floor(canvas!.clientWidth / cell));
      const h = Math.max(1, Math.floor(canvas!.clientHeight / cell));
      if (w === width && h === height) return;
      width = w; height = h;
      canvas!.width = width; canvas!.height = height;
      buffer = ctx!.createImageData(width, height);
      const ratios = sources.map(source => source.width / source.height);
      glyphHeight = Math.min(height * .82, width * .84 / (ratios[0] + ratios[1] + .08));
      const glyphWidth = glyphHeight * (ratios[0] + ratios[1] + .08);
      const left = (width - glyphWidth) / 2;
      top = (height - glyphHeight) / 2;
      innerLeft = left + ratios[0] * glyphHeight;
      innerRight = innerLeft + .08 * glyphHeight;
      const work = document.createElement("canvas");
      work.width = width; work.height = height;
      const workCtx = work.getContext("2d", { willReadFrequently: true });
      if (!workCtx) return;
      fields = sources.map((source, side) => {
        workCtx.clearRect(0, 0, width, height);
        workCtx.drawImage(source.image, source.x, source.y, source.width, source.height,
          side ? innerRight : left, top, ratios[side] * glyphHeight, glyphHeight);
        const pixels = workCtx.getImageData(0, 0, width, height).data;
        const mask = new Uint8Array(width * height);
        for (let i = 0; i < mask.length; i++) {
          mask[i] = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722 > 128 ? 1 : 0;
        }
        return distanceField(mask, width, height);
      });
      edges = [];
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        if (fields.some(field => field[y * width + x] > 0 && field[y * width + x] < 1.6)) edges.push({ x, y });
      }
      pointer.active = false; pointer.amount = 0;
      resolveInk();
    }
    function sample(field: Float32Array, x: number, y: number) {
      if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1) return -100;
      const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * width + ix;
      return (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy)
        + (field[i + width] * (1 - fx) + field[i + width + 1] * fx) * fy;
    }
    function frame(now: number) {
      raf = 0;
      if (disposed || !visible || document.hidden || !fields.length) { motionStatus(); return; }
      if (last && now - last < 1000 / 30) { raf = requestAnimationFrame(frame); return; }
      const dt = last ? Math.min((now - last) / 1000, .06) : 1 / 30;
      last = now;
      const explicit = now < interactionUntil;
      const moving = !pausedRef.current && (!reduced || explicit);
      if (moving && !reduced) time += dt;
      // A reduced-motion gesture is one bounded response, never an idle tail.
      if (reduced && !explicit) { pointer.active = false; pointer.amount = 0; }
      if (!pausedRef.current) pointer.amount += ((pointer.active && (!reduced || explicit) ? 1 : 0) - pointer.amount) * (1 - Math.exp(-dt * 12));
      if (pointer.amount < .001) pointer.amount = 0;
      const phase = reduced ? 0 : time % 7;
      const direction = Math.floor(time / 7) % 2 ? -1 : 1;
      const extension = smooth(4.5, 5.3, phase) * (1 - smooth(5.8, 6.4, phase));
      const contact = smooth(5.3, 5.8, phase) * (1 - smooth(6.1, 6.8, phase));
      const settling = Math.sin(clamp((phase - 6.4) / .6) * Math.PI * 2) * (1 - smooth(6.4, 7, phase));
      const leftShift = glyphHeight * (.015 * contact + .003 * settling);
      const rightShift = -glyphHeight * (.015 * smooth(5.4, 5.9, phase) * (1 - smooth(6.15, 6.85, phase)) + .003 * settling);
      const impulse = !pausedRef.current && explicit ? Math.sin(clamp((now - pulseStart) / 650) * Math.PI) : 0;
      const textureTime = reduced ? impulse * .7 : time;
      const px = pointer.x - pointer.ax, py = pointer.y - pointer.ay;
      const pointerLength = Math.hypot(px, py) || 1;
      const reach = Math.min(pointerLength, glyphHeight * .09) * pointer.amount;
      const pullX = px / pointerLength * reach, pullY = py / pointerLength * reach;
      const pixels = buffer.data;
      pixels.fill(0);
      const tendonY = top + glyphHeight * (direction > 0 ? .35 : .65);
      const tendonStart = direction > 0 ? innerLeft + leftShift - glyphHeight * .012 : innerRight + rightShift + glyphHeight * .012;
      const tendonEnd = direction > 0 ? innerRight + rightShift + glyphHeight * .012 : innerLeft + leftShift - glyphHeight * .012;
      const tendonTip = tendonStart + (tendonEnd - tendonStart) * extension;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const u = (x - width / 2) / glyphHeight, v = (y - top) / glyphHeight;
        const local = Math.exp(-((x - pointer.ax) ** 2 + (y - pointer.ay) ** 2) / (glyphHeight * .17) ** 2);
        const idle = reduced ? 0 : glyphHeight * .0045 * Math.sin(v * 8 + time * .7) * Math.sin(v * Math.PI);
        const wx = x - pullX * local;
        const wy = y - pullY * local;
        let d = Math.max(sample(fields[0], wx - leftShift - idle, wy), sample(fields[1], wx - rightShift + idle, wy));
        // Exactly one short S-shaped tissue bridge, attached to an inner source face.
        if (extension > .005 && x > Math.min(tendonStart, tendonTip) - 2 && x < Math.max(tendonStart, tendonTip) + 2) {
          const t = clamp((x - tendonStart) / (tendonEnd - tendonStart));
          const curve = Math.sin(t * Math.PI * 2) * glyphHeight * .019 * extension;
          const radius = Math.max(.65, glyphHeight * .010 * (1 - .5 * smooth(5.8, 6.4, phase))) * (1 - .35 * t);
          const tipDistance = Math.max(0, (x - tendonTip) * direction);
          d = Math.max(d, radius - Math.hypot(tipDistance, y - tendonY - curve));
        }
        if (d <= 0) continue;
        const edge = smooth(0, glyphHeight * .075, d);
        const current = Math.sin(v * 11 - u * 7 - textureTime * .8 + Math.sin(u * 6 + textureTime * .27));
        const vein = Math.pow(.5 + .5 * Math.sin(v * 24 + u * 13 + Math.sin(v * 9 - textureTime * .45) * 1.4), 10);
        const coverage = clamp(.46 + .35 * edge + .11 * current - .075 * vein + impulse * .06, .22, .96);
        if (coverage <= (BAYER[(y & 7) * 8 + (x & 7)] + .5) / 64) continue;
        const i = (y * width + x) * 4;
        pixels[i] = ink[0]; pixels[i + 1] = ink[1]; pixels[i + 2] = ink[2]; pixels[i + 3] = 255;
      }
      ctx!.putImageData(buffer, 0, 0);
      root!.dataset.ready = "true";
      motionStatus();
      if (moving || (!pausedRef.current && pointer.amount > 0)) raf = requestAnimationFrame(frame);
    }
    function position(clientX: number, clientY: number) {
      const rect = canvas!.getBoundingClientRect();
      pointer.x = (clientX - rect.left) / rect.width * width;
      pointer.y = (clientY - rect.top) / rect.height * height;
      let closest = Infinity;
      for (const edge of edges) {
        const distance = (edge.x - pointer.x) ** 2 + (edge.y - pointer.y) ** 2;
        if (distance < closest) { closest = distance; pointer.ax = edge.x; pointer.ay = edge.y; }
      }
      pointer.active = closest < (glyphHeight * .35) ** 2;
      wake();
    }
    function pulse() {
      pulseStart = performance.now(); interactionUntil = pulseStart + 650;
      wake();
    }
    function move(event: PointerEvent) {
      if (pausedRef.current || (reduced && performance.now() >= interactionUntil)) return;
      if (event.pointerType === "touch") {
        // Native vertical scrolling wins; no capture or preventDefault is needed.
        if (!pointerDown || Math.abs(event.clientX - pointerDown.x) < Math.abs(event.clientY - pointerDown.y) + 8) return;
      }
      position(event.clientX, event.clientY);
    }
    function down(event: PointerEvent) {
      if (pausedRef.current) return;
      pointerDown = { x: event.clientX, y: event.clientY };
      pulse(); position(event.clientX, event.clientY);
    }
    function release() { pointerDown = null; pointer.active = false; wake(); }
    function key(event: KeyboardEvent) {
      if (compact || pausedRef.current) return;
      if ([" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape"].includes(event.key)) event.preventDefault();
      if (event.key === " " || event.key === "Enter") pulse();
      else if (event.key === "Escape") { pointer.active = false; interactionUntil = 0; wake(); }
      else if (event.key.startsWith("Arrow")) {
        const rect = canvas!.getBoundingClientRect();
        const x = width / 2 + (event.key === "ArrowLeft" ? -.25 : event.key === "ArrowRight" ? .25 : 0) * glyphHeight;
        const y = top + glyphHeight * (event.key === "ArrowUp" ? .12 : event.key === "ArrowDown" ? .88 : .5);
        pulse(); position(rect.left + x / width * rect.width, rect.top + y / height * rect.height);
      }
    }
    function preferenceChanged() {
      reduced = preference.matches;
      if (reduced) { time = 0; pointer.active = false; pointer.amount = 0; interactionUntil = 0; }
      wake();
    }
    function visibilityChanged() {
      if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
      wake(); motionStatus();
    }
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
      wake(); motionStatus();
    });
    intersection.observe(root);
    const colors = new MutationObserver(resolveInk);
    colors.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    colors.observe(root, { attributes: true, attributeFilter: ["class", "style"] });
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointerleave", release);
    root.addEventListener("pointerup", release);
    root.addEventListener("pointercancel", release);
    root.addEventListener("blur", release);
    root.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", visibilityChanged);
    preference.addEventListener("change", preferenceChanged);
    loadSources(assetBase.replace(/\/$/, "")).then(loaded => { if (!disposed) { sources = loaded; resize(); } }).catch(() => {
      if (!disposed) { root.dataset.ready = "fallback"; root.dataset.motion = "static"; }
    });
    return () => {
      disposed = true; cancelAnimationFrame(raf); wakeRef.current = () => {};
      resizeObserver.disconnect(); intersection.disconnect(); colors.disconnect();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointerleave", release);
      root.removeEventListener("pointerup", release);
      root.removeEventListener("pointercancel", release);
      root.removeEventListener("blur", release);
      root.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", visibilityChanged);
      preference.removeEventListener("change", preferenceChanged);
    };
  }, [compact,assetBase]);

  return (
    <div ref={rootRef} className={`${styles.root}${className ? ` ${className}` : ""}`}
      data-orinadus-dither="" data-compact={compact ? "true" : "false"} data-ready="false" data-motion="loading"
      role={compact ? undefined : "img"} tabIndex={compact ? undefined : 0}
      aria-label={compact ? undefined : "Interactive Orinadus monogram. Move the pointer or use arrow keys to shape the current; Enter or Space pulses; Escape settles."}
      aria-hidden={compact ? true : undefined}>
      <svg className={styles.fallback} viewBox="1045 74 96 78" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <filter id={`${fallbackId}-ink`}><feColorMatrix type="luminanceToAlpha" /><feComponentTransfer><feFuncA type="discrete" tableValues="1 1 1 0" /></feComponentTransfer></filter>
          <mask id={fallbackId} x="1045" y="74" width="96" height="78" maskUnits="userSpaceOnUse" style={{maskType:"alpha"}}>
            <image href={`${assetBase.replace(/\/$/, "")}/orinadus.png`} width="1584" height="396" filter={`url(#${fallbackId}-ink)`} />
          </mask>
        </defs>
        <rect x="1045" y="74" width="96" height="78" fill="currentColor" mask={`url(#${fallbackId})`} />
      </svg>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </div>
  );
}
