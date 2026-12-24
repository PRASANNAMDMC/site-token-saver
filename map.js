// Finds where something is, without printing whole files. Always reads the files as they are now.
import fs from 'node:fs';
import path from 'node:path';
import { Stop } from './common.js';
const CODE = /\.(php|m?js|ts|tsx|jsx|css|html|py|sh|sql)$/, SKIP = /(^|\/)(vendor|node_modules|dist|build|\.git|uploads|cache)(\/|$)|\.min\./;
const DEF = [/\bfunction\s+&?(\w+)\s*\(/, /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/, /\b(?:class|interface|trait)\s+(\w+)/, /CREATE TABLE(?: IF NOT EXISTS)?\s+[`"]?(\w+)/i, /\bid="([\w-]+)"/, /(?:act|action|\ba)['"\]) ]*\s*===?\s*['"]([\w-]+)['"]/, /^\s*def\s+(\w+)/, /^\s*([.#][\w-]+)[^{};]*\{/];
export function map(site, word) {
  if (!site.folder || !fs.existsSync(site.folder)) throw new Stop('This website has no "folder" set.');
  const files = fs.readdirSync(site.folder, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => CODE.test(f) && !SKIP.test(f)), read = f => fs.readFileSync(path.join(site.folder, f), 'utf8').split(/\r?\n/);
  if (!word || files.some(f => f.startsWith(word.replace(/\/$/, '') + '/'))) {
    const list = files.filter(f => !word || f.startsWith(word.replace(/\/$/, '') + '/')).sort(), dirs = new Map();
    if (!word && list.length > 60) { for (const f of list) { const d = f.includes('/') ? f.split('/').slice(0, -1).join('/') : '.'; (dirs.get(d) ?? dirs.set(d, []).get(d)).push(path.basename(f)); } console.log(site.folder); for (const [d, l] of dirs) console.log(`${d}/ (${l.length}): ${l.slice(0, 14).join(' ')}${l.length > 14 ? ' ...' : ''}`); return true; }
    for (const f of list) { const l = read(f), say = l.slice(0, 12).map(x => x.match(/(?:\/\/|\/\*+|#(?!!)|<title>|<!--)\s*(.{12,})/)?.[1]).find(Boolean); console.log(`${f} (${l.length})${say ? ' ' + say.replace(/(\*\/|-->|<\/title>).*/, '').slice(0, 95) : ''}`); } return true;
  }
  const w = word.toLowerCase(), hits = [];
  for (const f of files) read(f).forEach((l, i) => { if (!l.toLowerCase().includes(w)) return; const defs = DEF.map(r => l.match(r)?.[1]?.toLowerCase()).filter(Boolean), s = defs.includes(w) || defs.includes('.' + w) || defs.includes('#' + w) ? 3 : defs.some(d => d.includes(w)) ? 2 : 1, x = l.toLowerCase().indexOf(w); hits.push([s, `${f}:${i + 1}: ${l.slice(Math.max(0, x - 40), x + 80).trim()}`, f]); });
  if (!hits.length) { console.log(`"${word}" is not in ${files.length} files`); return true; }
  hits.sort((a, b) => b[0] - a[0]); const best = hits.filter(h => h[0] > 1), show = (best.length ? best : hits).slice(0, 12); for (const h of show) console.log(h[1]);
  if (hits.length > show.length) { const c = new Map(); for (const h of hits) c.set(h[2], (c.get(h[2]) ?? 0) + 1); console.log(`${hits.length} places in all: ${[...c].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, n]) => `${f} x${n}`).join(', ')}`); } return true;
}
