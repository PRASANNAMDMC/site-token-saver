// Is the website well? Reads only; changes nothing on the server.
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { HERE, Stop, ssh, pages } from './common.js';
const cert = host => new Promise(done => { const s = tls.connect(443, host, { servername: host, timeout: 10_000 }, () => { done(Math.floor((Date.parse(s.getPeerCertificate().valid_to) - Date.now()) / 864e5)); s.end(); }); s.on('error', () => done(null)); s.on('timeout', () => { done(null); s.destroy(); }); });
/** What to say about the days left. null: could not be read, undefined: the website has no certificate. */
export const certFault = days => days === undefined ? '' : days === null ? 'security certificate could not be read' : days < 1 ? 'security certificate ends within a day' : days < 14 ? `security certificate ends in ${days} day${days === 1 ? '' : 's'}` : '';
// Lines of today and yesterday, as PHP [24-Dec-2026 ..., Apache [Thu Dec 24 ... 2026], nginx 2026/12/24 or plain 2026-12-24 write them.
const logScript = file => `export LC_ALL=C; f="$HOME"/'${file}'
if [ -f "$f" ]; then
  day() { date "$@" 2>/dev/null; }
  F='+[[]?(%Y-%m-%d|%Y/%m/%d|%d-%b-%Y|%a %b %d [0-9:.]+ %Y)'
  P="^($(day "$F")|$(day -d yesterday "$F" || day -v-1d "$F"))"
  R=$(tail -c 300000 "$f" | grep -aE "$P" || true)
  echo "error log: $(printf '%s' "$R" | grep -ac '' || true) lines since yesterday"
  [ -z "$R" ] || printf '%s\\n' "$R" | tail -2 | cut -c1-150 | sed -E 's/[0-9]{10}/PHONE/g; s/[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+/EMAIL/g; s/^/  /'
else echo "error log: no file"; fi`;
export async function health(site) {
  const h = site.health; if (!h) throw new Stop('This website has no "health" set.');
  const t = Date.now(), log = h.log && logScript(h.log);
  const [p, days, l, php] = await Promise.all([pages(h.address, h.pages), h.address.startsWith('https') ? cert(new URL(h.address).hostname) : undefined,
    h.ssh && log ? ssh(h.ssh, `${log}\nexit 0\n`) : null, h.ssh && h.php ? ssh(h.ssh, 'php', fs.readFileSync(path.join(HERE, 'health', h.php))) : null]);
  const warn = [];
  if (p.bad.length) warn.push(...p.bad.slice(0, 6)); if (certFault(days)) warn.push(certFault(days));
  console.log(`pages: ${p.pages - p.bad.filter(b => h.pages?.length).length < p.pages ? 'see below' : `${p.pages} open, ${p.files} files open`}; certificate ${days === undefined ? 'none (http)' : `${days ?? '?'} days`}; checked in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  if (l) { if (l.code) warn.push(`server not reached: ${l.err.trim().split('\n').pop()}`); else console.log(l.out.trim()); }
  if (php) { const o = php.out.trim(); if (php.code || /Fatal error|Uncaught/.test(o)) warn.push(`database check failed: ${(o || php.err).split('\n')[0].slice(0, 160)}`); else { console.log(o); warn.push(...o.split('\n').filter(x => x.startsWith('WARN '))); } }
  console.log(warn.length ? `NEEDS A LOOK:\n  ${warn.join('\n  ')}` : 'All well'); return !warn.length;
}
