// Offline stand-in for the image hosts, so the thumbnail code can be tested
// without network access:
//   node --import ./test/fake-images.mjs scripts/build-showcase.mjs --fixture test/fixture-issues.json
// Needs sharp installed (npm install --no-save sharp) to draw the images.
import sharp from 'sharp';

const realFetch = globalThis.fetch;
const art = (title, bg, fg) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000">
      <rect width="1600" height="1000" fill="${bg}"/>
      <rect x="0" y="0" width="1600" height="72" fill="${fg}" opacity=".12"/>
      <rect x="40" y="120" width="420" height="820" fill="${fg}" opacity=".08"/>
      <rect x="500" y="120" width="1060" height="380" fill="${fg}" opacity=".1"/>
      <polyline points="520,460 700,380 860,420 1020,260 1180,300 1340,180 1540,220" fill="none" stroke="#ff3616" stroke-width="8"/>
      <rect x="500" y="540" width="520" height="400" fill="${fg}" opacity=".08"/>
      <rect x="1040" y="540" width="520" height="400" fill="${fg}" opacity=".08"/>
      <text x="40" y="50" font-family="sans-serif" font-size="32" font-weight="700" fill="${fg}">${title}</text>
    </svg>`),
  )
    .png()
    .toBuffer();

const IMAGES = {
  'github.com/user-attachments/assets/0f6c1d2e-tripwire': () => art('Tripwire · abuse clusters', '#101418', '#ffffff'),
  'github.com/user-attachments/assets/9b1e-glassbox': () => art('Glassbox · run timeline', '#f4f4f1', '#121212'),
  'opengraph.githubassets.com/builder-day/span-trace/glassbox': () => art('span-trace/glassbox', '#ffffff', '#24292f'),
};

globalThis.fetch = async (input, init) => {
  const u = new URL(String(input));
  const make = IMAGES[u.host + u.pathname];
  if (make) return new Response(await make(), { headers: { 'content-type': 'image/png' } });
  if (/githubassets\.com|user-attachments/.test(u.href)) return new Response('not found', { status: 404 });
  return realFetch(input, init);
};
