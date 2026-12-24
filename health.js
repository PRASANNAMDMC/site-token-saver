// Is the website well? Reads only; changes nothing on the server.
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { HERE, Stop, ssh, pages } from './common.js';
const cert = host => new Promise(done => { const s = tls.connect(443, host, { servername: host, timeout: 10_000 }, () => { done(Math.floor((Date.parse(s.getPeerCertificate().valid_to) - Date.now()) / 864e5)); s.end(); }); s.on('error', () => done(null)); s.on('timeout', () => { done(null); s.destroy(); }); });
export async function health(site) {
  const h = site.health; if (!h) throw new Stop('This website has no "health" set.');
  const t = Date.now(), log = h.log && `f="$HOME"/'${h.log}'; if [ -f "$f" ]; then echo "error log: $(tail -c 300000 "$f" | grep -aE "^($(date +%Y-%m-%d)|$(date -d yesterday +%Y-%m-%d))" | wc -l) lines since yesterday"; tail -c 300000 "$f" | grep -aE "^($(date +%Y-%m-%d)|$(date -d yesterday +%Y-%m-%d))" | tail -2 | cut -c1-150 | sed -E 's/[0-9]{10}/PHONE/g; s/[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+/EMAIL/g; s/^/  /'; else echo "error log: no file"; fi`;
  const [p, days, l, php] = await Promise.all([pages(h.address, h.pages), h.address.startsWith('https') ? cert(new URL(h.address).hostname) : 0,
    h.ssh && log ? ssh(h.ssh, `${log}\nexit 0\n`) : null, h.ssh && h.php ? ssh(h.ssh, 'php', fs.readFileSync(path.join(HERE, 'health', h.php))) : null]);
  const warn = [];
  if (p.bad.length) warn.push(...p.bad.slice(0, 6)); if (days === null) warn.push('security certificate could not be read'); else if (days && days < 14) warn.push(`security certificate ends in ${days} days`);
  console.log(`pages: ${p.pages - p.bad.filter(b => h.pages?.length).length < p.pages ? 'see below' : `${p.pages} open, ${p.files} files open`}; certificate ${days ?? '?'} days; checked in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  if (l) { if (l.code) warn.push(`server not reached: ${l.err.trim().split('\n').pop()}`); else console.log(l.out.trim()); }
  if (php) { const o = php.out.trim(); if (php.code || /Fatal error|Uncaught/.test(o)) warn.push(`database check failed: ${(o || php.err).split('\n')[0].slice(0, 160)}`); else { console.log(o); warn.push(...o.split('\n').filter(x => x.startsWith('WARN '))); } }
  console.log(warn.length ? `NEEDS A LOOK:\n  ${warn.join('\n  ')}` : 'All well'); return !warn.length;
}
