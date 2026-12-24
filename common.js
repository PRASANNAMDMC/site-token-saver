import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BASH = ['C:/Program Files/Git/bin/bash.exe', '/bin/bash'].find(f => fs.existsSync(f)) ?? 'bash';
export const LAB = process.env.DEVICE_LAB ?? (['Device Lab', 'device-lab'].map(d => path.join(HERE, '..', d)).find(d => fs.existsSync(d)) ?? path.join(HERE, '..', 'device-lab'));
export class Stop extends Error {}
export function site(name) {
  if (!/^[\w-]+$/.test(name ?? '')) throw new Stop(`Give a website name: ${names().join(', ')}`);
  const f = path.join(HERE, 'sites', name + '.json');
  if (!fs.existsSync(f)) throw new Stop(`There is no sites/${name}.json. Known: ${names().join(', ')}`);
  try { return { name, ...JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch (e) { throw new Stop(`sites/${name}.json is not valid: ${e.message}`); }
}
export const names = () => fs.readdirSync(path.join(HERE, 'sites')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
/** Runs a program. Never throws: gives { code, out }. */
export const run = (cmd, args, { input, cwd, env, timeout = 100_000 } = {}) => new Promise(done => {
  const p = spawn(cmd, args, { cwd, windowsHide: true, env: { ...process.env, PYTHONUTF8: '1', ...env } }), out = [], err = []; let late = false;
  const t = setTimeout(() => { late = true; p.kill(); }, timeout);
  p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => err.push(d)); p.on('error', e => { clearTimeout(t); done({ code: 127, out: '', err: e.message }); });
  p.on('close', code => { clearTimeout(t); done({ code: late ? 124 : code, out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8') + (late ? `\nstopped after ${timeout / 1000}s` : '') }); });
  p.stdin.on('error', () => {}); p.stdin.end(input);
});
/** Runs a script on the server. A host written as "local:<folder>" is a practice server on this computer. */
export const ssh = (host, script, input) => {
  const here = host.startsWith('local:') && { HOME: host.slice(6) }, opt = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', host];
  if (input === undefined) return here ? run(BASH, ['-s'], { input: script, env: here }) : run('ssh', [...opt, 'bash -s'], { input: script });
  return here ? run(BASH, ['-c', script], { input, env: here }) : run('ssh', [...opt, script], { input });
};
export const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
/** Opens every page and the files it uses. Returns a list of faults. */
export async function pages(address, list = ['']) {
  const bad = [], files = new Set(), base = new URL(address);
  const get = async u => { try { const r = await fetch(u, { headers: { 'user-agent': 'site-check' }, signal: AbortSignal.timeout(20_000) }); return [r.status, r]; } catch (e) { return [0, null, e.cause?.code ?? e.message]; } };
  await Promise.all(list.map(async p => {
    const u = new URL(p, base), [s, r, why] = await get(u); if (s !== 200) { bad.push(`${u.pathname}: ${s || why}`); await r?.body?.cancel(); return; }
    const t = await r.text(), m = t.match(/(Fatal error|Parse error|Uncaught \w+|<b>Warning<\/b>)[^<]{0,80}/); if (m) bad.push(`${u.pathname}: ${m[0]}`);
    for (const [tag, x] of t.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"#]+)"[^>]*>/g)) { if (/^<link/.test(tag) && !/stylesheet|icon|preload/.test(tag)) continue; const f = new URL(x.replace(/&amp;/g, '&'), r.url); if (f.origin === base.origin && /\.\w+$/.test(f.pathname)) files.add(f.href); }
  }));
  const queue = [...files]; await Promise.all(Array.from({ length: 6 }, async () => { for (let f; (f = queue.shift());) { const [s, r, why] = await get(f); await r?.body?.cancel(); if (s !== 200) bad.push(`${new URL(f).pathname}: ${s || why}`); } }));
  return { bad, pages: list.length, files: files.size };
}
