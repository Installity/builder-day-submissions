// Downloads one thumbnail per submission into the built site, so the page never
// hotlinks images and a dead link can't break it.
//
// Sources, in order: the team's Screenshot, then the GitHub preview card of
// their repository. If both fail, the card shows a generated placeholder.
//
// If `sharp` is installed (the workflow installs it), images are resized to
// 1200px wide WebP. Without it, they are copied as they are.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { githubRepo } from './parse.mjs';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const WIDTH = 1200;

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  sharp = null;
}

/** Image type from the first bytes. SVG and anything else is refused. */
function sniff(buf) {
  const b = buf.subarray(0, 12);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

async function download(url) {
  // No credentials: these are arbitrary hosts.
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'image/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('too large');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function save(buf, base) {
  const type = sniff(buf);
  if (!type) throw new Error('not a PNG, JPG, GIF or WebP image');
  if (sharp) {
    const out = await sharp(buf, { limitInputPixels: 50e6, animated: false })
      .rotate()
      .resize({ width: WIDTH, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    await writeFile(`${base}.webp`, out);
    return 'webp';
  }
  await writeFile(`${base}.${type}`, buf);
  return type;
}

/** Candidate image URLs for a submission, best first. */
export function thumbSources(sub) {
  const out = [];
  if (sub.screenshot) out.push({ kind: 'screenshot', url: sub.screenshot });
  const gh = githubRepo(sub.links.repo);
  if (gh) out.push({ kind: 'repo-card', url: `https://opengraph.githubassets.com/builder-day/${gh}` });
  return out;
}

/**
 * Sets sub.thumb = { src, kind } (src relative to the site root) or null.
 * Writes files into <outDir>/thumbs/.
 */
export async function addThumbs(subs, outDir, { fetchImages = true, concurrency = 6 } = {}) {
  const dir = join(outDir, 'thumbs');
  const queue = [...subs];
  const stats = { screenshot: 0, 'repo-card': 0, none: 0 };
  async function worker() {
    for (let sub; (sub = queue.shift()); ) {
      sub.thumb = null;
      if (fetchImages) {
        for (const { kind, url } of thumbSources(sub)) {
          try {
            const ext = await save(await download(url), join(dir, String(sub.number)));
            sub.thumb = { src: `thumbs/${sub.number}.${ext}`, kind };
            break;
          } catch (e) {
            console.warn(`#${sub.number}: ${kind} thumbnail skipped (${e.cause?.message || e.message})`);
          }
        }
      }
      stats[sub.thumb?.kind || 'none']++;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  console.log(
    `Thumbnails: ${stats.screenshot} screenshots, ${stats['repo-card']} repo cards, ${stats.none} placeholders${sharp ? '' : ' (sharp not installed, images not resized)'}`,
  );
}
