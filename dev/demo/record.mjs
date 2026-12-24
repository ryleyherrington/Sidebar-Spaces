// Records a short feature demo of the side panel, using the test page
// (dev/index.html and its sample data) in your installed Chrome.
//
//   python3 dev/serve.py            (in one terminal)
//   cd dev && npm install && npm run demo   (needs ffmpeg and Pillow)
//
// Frames come straight from Chrome (its screencast). ffmpeg turns them into
// demo.mp4, and webp.py (Pillow) into demo.webp for the README, both at the
// repo root. The pointer is drawn by the page, because screen captures don't
// include the real one. A Chrome window opens off-screen while it records.

import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'out');
const URL = process.env.DEMO_URL || 'http://127.0.0.1:8765/dev/index.html';
const SIZE = { width: 380, height: 820 };
const SCALE = 2; // record at 2x for a sharp video

// A pointer and a click ripple that follow the (synthetic) mouse.
const CURSOR = `
addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div');
  c.id = 'demo-cursor';
  c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M5 3l14 8-6.2 1.6L9.6 19z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none',
    transform: 'translate(-100px,-100px)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' });
  document.documentElement.append(c);
  const ring = (x, y) => {
    const r = document.createElement('div');
    Object.assign(r.style, { position: 'fixed', left: x - 14 + 'px', top: y - 14 + 'px', width: '28px', height: '28px',
      borderRadius: '50%', background: 'rgba(255,255,255,.45)', boxShadow: '0 0 0 1.5px rgba(255,255,255,.8)',
      zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .35s ease-out, opacity .35s ease-out' });
    document.documentElement.append(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(1.6)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 400);
  };
  addEventListener('pointermove', (e) => { c.style.transform = 'translate(' + (e.clientX - 5) + 'px,' + (e.clientY - 3) + 'px)'; }, true);
  addEventListener('pointerdown', (e) => ring(e.clientX, e.clientY), true);
});`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// Headless Chrome only captures at 1x, so use a real window, parked off-screen.
const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: ['--window-position=-4000,-4000', `--window-size=${SIZE.width + 20},${SIZE.height + 100}`],
});
const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: SCALE, colorScheme: 'dark' });
await context.addInitScript(CURSOR);
const page = await context.newPage();
await page.goto(URL);
await page.waitForSelector('.space-head');
await page.waitForTimeout(800); // favicons and the first stagger

// Chrome sends a frame whenever the page changes; keep each with its time.
const frames = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  frames.push({ t: metadata.timestamp, data });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', {
  format: 'jpeg',
  quality: 92,
  everyNthFrame: 2, // plenty for 30 fps out
  maxWidth: SIZE.width * SCALE,
  maxHeight: SIZE.height * SCALE,
});

const mouse = { x: 300, y: 600 };
const wait = (ms) => page.waitForTimeout(ms);
async function moveTo(target, { steps = 22, dx = 0, dy = 0 } = {}) {
  const box = await (typeof target === 'string' ? page.locator(target).first() : target).boundingBox();
  const x = box.x + box.width / 2 + dx;
  const y = box.y + box.height / 2 + dy;
  await page.mouse.move(x, y, { steps });
  Object.assign(mouse, { x, y });
  return { x, y };
}
async function click(target, opts = {}) {
  await moveTo(target, opts);
  await wait(opts.pause ?? 180);
  await page.mouse.click(mouse.x, mouse.y, { button: opts.button || 'left' });
}
const row = (cls, text) => page.locator(cls, { hasText: text }).first();

// 1. Snow
await page.mouse.move(mouse.x, mouse.y);
await wait(1600);

// 2. Theme menu: preview palettes, keep one, light/dark, grain
await moveTo('.space-head', { dx: 40 });
await wait(350);
await click('.act.palette');
await wait(600);
for (const i of [0, 1, 2, 4, 6]) {
  await moveTo(page.locator('.swatch').nth(i), { steps: 12 });
  await wait(650);
}
await click(page.locator('.swatch').nth(3), { steps: 12 }); // Ocean
await wait(700);
await click(page.locator('.seg').nth(1)); // Light
await wait(900);
const thumb = await page.locator('.grain-slider').boundingBox();
await moveTo(page.locator('.grain-slider'));
await page.mouse.down();
await page.mouse.move(thumb.x + thumb.width * 0.9, mouse.y, { steps: 18 });
await page.mouse.up();
await wait(700);
await page.keyboard.press('Escape');
await wait(600);

// 3. Collapse Admin to make room, then right-click a tab and pin it to Work
await click(row('.row.folder', 'Admin'), { dx: 30 });
await wait(800);
await click(row('.row.tab', 'Hacker News'), { button: 'right', dx: -40 });
await wait(800);
await click(row('.menu-item', 'Pin to another space'));
await wait(700);
await click(row('.menu-item', 'Work'));
await wait(900);

// 4. Change a folder's icon with the emoji picker
await click(row('.row.folder', 'AI').locator('.folder-icon'));
await wait(600);
await page.keyboard.type('robot', { delay: 140 });
await wait(700);
await moveTo(page.locator('.picker-emoji:visible').first(), { steps: 14 });
await wait(300);
await page.mouse.click(mouse.x, mouse.y);
await wait(1000);

// 5. Switch spaces: the tab pinned to Work is there
await click(row('.space-chip', 'Work'));
await wait(1300);
await moveTo(row('.row.link', 'Hacker News'), { dx: -30 });
await wait(900);
await click(row('.space-chip', 'Personal'));
await wait(1400);

const endT = Date.now() / 1000;
await cdp.send('Page.stopScreencast');
await browser.close();

// Write the frames out with how long each stays on screen, for ffmpeg.
const list = ['ffconcat version 1.0'];
frames.forEach((f, i) => {
  const name = `f${String(i).padStart(5, '0')}.jpg`;
  writeFileSync(join(out, name), Buffer.from(f.data, 'base64'));
  const next = frames[i + 1]?.t ?? Math.max(f.t + 0.04, endT);
  list.push(`file ${name}`, `duration ${(next - f.t).toFixed(4)}`);
});
list.push(`file f${String(frames.length - 1).padStart(5, '0')}.jpg`); // concat needs the last one twice
writeFileSync(join(out, 'frames.txt'), list.join('\n'));
console.log(`demo: ${frames.length} frames, ${(endT - frames[0].t).toFixed(1)}s`);

const input = ['-f', 'concat', '-safe', '0', '-i', join(out, 'frames.txt')];
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, ...args], { stdio: 'inherit' });
ff(['-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', join(root, 'demo.mp4')]);
const small = join(out, 'small');
mkdirSync(small);
ff(['-vf', `fps=15,scale=${SIZE.width}:-1:flags=lanczos`, join(small, '%04d.png')]);
execFileSync('python3', [join(here, 'webp.py'), small, join(root, 'demo.webp'), '15'], { stdio: 'inherit' });
console.log('wrote demo.mp4 and demo.webp');
