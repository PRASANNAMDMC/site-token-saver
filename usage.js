#!/usr/bin/env node
// Shows where Claude Code tokens went. Reads only the chat records on this computer; sends nothing anywhere.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), CACHE = path.join(HERE, 'cache.json'), VERSION = 4;
const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
if (process.argv.includes('--help')) { console.log('node usage.js [--days 30] [--project part-of-folder-name] [--chats 5]'); process.exit(0); }
const days = Number(arg('days', 30)), only = arg('project', ''), top = Number(arg('chats', 5));
if (!(days > 0)) { console.error('--days needs a number'); process.exit(2); }

// Dollars per million tokens: new, written for 5 min, written for 1 hour, re-read, output. platform.claude.com/docs/en/about-claude/pricing (Dec 2026).
// Only the ratios matter here. Models not listed use the general ratios, so their share is an estimate.
const price = m => /opus-5-[56]/.test(m) ? [4, 5, 8, .2, 20] : /opus-(5|4-[5-8])/.test(m) ? [5, 6.25, 10, .5, 25] : /haiku/.test(m) ? [1, 1.25, 2, .1, 5] : [3, 3.75, 6, .3, 15];
const PICTURE = 1500;   // rough size of one picture
const LIMITS = [150_000, 200_000, 300_000];
const zero = () => ({ steps: 0, max: 0, start: 0, write: 0, read: 0, out: 0, fresh: 0, reload: 0, reloads: 0, pics: 0, repeat: 0, kept: { start: 0, pictures: 0, commands: 0, files: 0, other: 0, talk: 0 }, limit: LIMITS.map(() => 0) });

async function readChat(file) {
  const byDay = {}, names = new Map(), seen = new Set(), reads = new Set(); let base = 0, lastAt = 0, packed = false, sub = file.includes(`${path.sep}subagents${path.sep}`), now = { pictures: 0, commands: 0, files: 0, other: 0 };
  for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (d.isCompactSummary) packed = true;
    if (d.isCompactSummary) now = { pictures: 0, commands: 0, files: 0, other: 0 };
    const m = d.message, c = m?.content; if (!m || !d.timestamp) continue;
    const s = byDay[d.timestamp.slice(0, 10)] ??= zero();
    if (d.type === 'assistant') {
      if (Array.isArray(c)) for (const b of c) if (b.type === 'tool_use') names.set(b.id, b);
      const u = m.usage; if (!u || !m.id || seen.has(m.id)) continue; seen.add(m.id);
      const [pn, p5, p1, pr, po] = price(m.model ?? ''), r = u.cache_read_input_tokens ?? 0, w = u.cache_creation_input_tokens ?? 0, h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0, n = u.input_tokens ?? 0, ctx = r + w + n;
      if (!ctx) continue;
      if (!base) { base = ctx; s.start = sub ? 0 : ctx; }
      const at = Date.parse(d.timestamp), wcost = h * p1 + (w - h) * p5;
      if (lastAt && !packed && w > 50_000 && w > ctx / 2) { s.reload += wcost; s.reloads++; if (at - lastAt > 55 * 60e3) s.afterBreak = (s.afterBreak ?? 0) + 1; }
      lastAt = at; packed = false; s.steps++; s.max = Math.max(s.max, ctx); s.read += r * pr; s.write += h * p1 + (w - h) * p5; s.fresh += n * pn; s.out += (u.output_tokens ?? 0) * po;
      const cost = r * pr, st = Math.min(base, ctx), known = now.pictures + now.commands + now.files + now.other, k = known > ctx - st ? (ctx - st) / known : 1;
      s.kept.start += cost * st / ctx; for (const x in now) s.kept[x] += cost * now[x] * k / ctx; s.kept.talk += cost * (ctx - st - known * k) / ctx;
      LIMITS.forEach((q, i) => { s.limit[i] += Math.max(0, r - q) * pr; });
    } else if (d.type === 'user' && Array.isArray(c)) for (const b of c) {
      if (b.type === 'image') { now.pictures += PICTURE; s.pics++; }
      if (b.type !== 'tool_result') continue;
      const t = names.get(b.tool_use_id), parts = Array.isArray(b.content) ? b.content : [{ type: 'text', text: String(b.content ?? '') }];
      let size = 0; for (const x of parts) if (x.type === 'image') { now.pictures += PICTURE; s.pics++; } else size += (x.text?.length ?? 0) / 4;
      now[/^(Bash|PowerShell)$/.test(t?.name) ? 'commands' : t?.name === 'Read' ? 'files' : 'other'] += size;
      if (t?.name === 'Read') { const key = `${t.input?.file_path}|${t.input?.offset ?? 0}`; if (reads.has(key)) s.repeat++; reads.add(key); }
    }
  }
  return byDay;
}

let cache = {}; try { const c = JSON.parse(fs.readFileSync(CACHE, 'utf8')); if (c.version === VERSION) cache = c.files; } catch { /* first run */ }
const cut = Date.now() - days * 864e5, from = new Date(cut).toISOString().slice(0, 10), keep = {}, chats = new Map();
if (!fs.existsSync(ROOT)) { console.log(`No Claude Code chats found in ${ROOT}`); process.exit(0); }
const files = fs.readdirSync(ROOT, { recursive: true }).filter(f => f.endsWith('.jsonl') && f.toLowerCase().includes(only.toLowerCase()));
const add = (a, b) => { for (const k in b) if (k === 'max') a.max = Math.max(a.max, b.max); else if (Array.isArray(b[k])) b[k].forEach((v, i) => { a[k][i] += v; }); else if (typeof b[k] === 'object') add(a[k], b[k]); else a[k] = (a[k] ?? 0) + b[k]; return a; };
const all = zero(), starts = []; let main = 0;
for (const f of files) {
  const full = path.join(ROOT, f), st = fs.statSync(full); if (st.mtimeMs < cut) continue;
  const tag = `${st.size}-${Math.round(st.mtimeMs)}`;
  const data = cache[f]?.tag === tag ? cache[f].data : await readChat(full); keep[f] = { tag, data };
  const parts = f.split(path.sep), id = parts.slice(0, 2).join('/').replace('.jsonl', '');
  for (const [day, s] of Object.entries(data)) if (day >= from) { add(all, s); if (s.start) { starts.push(s.start); main++; } chats.set(id, add(chats.get(id) ?? zero(), s)); }
}
fs.writeFileSync(CACHE, JSON.stringify({ version: VERSION, files: { ...cache, ...keep } }));
const cost = s => s.read + s.write + s.fresh + s.out, total = cost(all);
if (!total) { console.log('No Claude Code use found for that choice.'); process.exit(0); }
const pc = v => `${Math.round(v / total * 100)}%`.padStart(4), k = n => `${Math.round(n / 1000)}k`; starts.sort((a, b) => a - b);
console.log(`Last ${days} days: ${chats.size} chats, ${all.steps} steps. Share of usage, weighted by official prices:`);
console.log(`${pc(all.read)}  re-reading the chat at every step`);
const label = { start: 'start-up text (connectors, skills, instructions)', talk: 'conversation, commands and code written, summaries', commands: 'command results', files: 'files read', pictures: 'pictures (estimate)', other: 'other tool results' };
for (const [n, v] of Object.entries(all.kept).sort((a, b) => b[1] - a[1])) console.log(`      ${pc(v)}  ${label[n]}`);
console.log(`${pc(all.reload)}  loading a big chat again (${all.reloads} times, ${all.afterBreak ?? 0} of them after a break of about an hour or more)\n${pc(all.write + all.fresh - all.reload)}  reading new things for the first time\n${pc(all.out)}  Claude's writing and thinking`);
console.log(`A new chat starts at about ${k(starts[starts.length >> 1] ?? 0)} tokens. Pictures: ${all.pics}. Files read again: ${all.repeat}.`);
console.log('If chats were summarised sooner, re-reading saves at most: ' + LIMITS.map((q, i) => `${k(q)} limit ${pc(all.limit[i]).trim()}`).join(', '));
console.log('Biggest chats:'); for (const [id, s] of [...chats].sort((a, b) => cost(b[1]) - cost(a[1])).slice(0, top)) console.log(`${pc(cost(s))}  ${id.split('/')[0].replace(/^.*?-(Desktop|Documents|Downloads)-/, '')}  ${id.split('/')[1]?.slice(0, 8) ?? ''}  ${s.steps} steps, largest ${k(s.max)}`);
