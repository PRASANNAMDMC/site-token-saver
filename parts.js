// Ready-made, tested parts to copy into another website.
import fs from 'node:fs';
import path from 'node:path';
import { HERE, Stop } from './common.js';
export function parts(name, dest) {
  if (!fs.existsSync(path.join(HERE, 'parts.json'))) throw new Stop('No parts yet. Copy parts.example.json to parts.json and list your own.');
  const all = JSON.parse(fs.readFileSync(path.join(HERE, 'parts.json'), 'utf8'));
  if (!name) { for (const [k, p] of Object.entries(all)) console.log(`${k}: ${p.what}`); return true; }
  const p = all[name]; if (!p) throw new Stop(`No such part. Known: ${Object.keys(all).join(', ')}`);
  const files = p.files.map(f => [path.join(p.from, f), f]), gone = files.filter(([f]) => !fs.existsSync(f)); if (gone.length) throw new Stop(`Missing: ${gone.map(g => g[1]).join(', ')}`);
  if (!dest) { console.log(`${p.what}\nfrom ${p.from}: ${p.files.join(', ')}\nneeds: ${p.needs}\nchange: ${p.change}`); return true; }
  const taken = files.filter(([, f]) => fs.existsSync(path.join(dest, f))); if (taken.length) throw new Stop(`Not copied, already there: ${taken.map(x => x[1]).join(', ')}`);
  for (const [a, f] of files) { fs.mkdirSync(path.dirname(path.join(dest, f)), { recursive: true }); fs.cpSync(a, path.join(dest, f), { recursive: true }); }
  console.log(`copied ${files.length} to ${dest}\nneeds: ${p.needs}\nchange: ${p.change}`); return true;
}
