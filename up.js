// Upload: compare, check, back up, upload, check again. Only the listed files are ever touched.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { HERE, BASH, Stop, run, ssh, q, pages } from './common.js';
const md5 = b => createHash('md5').update(b).digest('hex'), TEXT = /\.(php|js|mjs|css|html|json|webmanifest|txt|xml|svg)$/;

export async function up(site, name, o) {
  const t = site.uploads?.[name]; if (!t) throw new Stop(`Choose where to upload: ${Object.keys(site.uploads ?? {}).join(', ') || 'none set'}`);
  if (t.live && !o['live-ok'] && !o.dry) throw new Stop(`"${name}" is the LIVE website. ${t.rule ?? 'Ask the owner first.'} Then add --live-ok.`);
  if (t.script) {   // the project has its own upload script: use it, but keep the output short
    if (o.undo) throw new Stop('This website uses its own upload script. Undo with its own backup.');
    if (o.dry) { console.log(`would run: ${t.script}   in ${t.from}`); return true; }
    const r = await run(BASH, ['-c', t.script], { cwd: t.from, timeout: 540_000 });
    if (r.code) { console.log(`UPLOAD FAILED (exit ${r.code})\n${(r.out + r.err).trim().split('\n').slice(-12).join('\n')}`); return false; }
    return finish(t, 'uploaded with its own script');
  }
  if (o.undo) return undo(site, name, t, o);

  // 1. Collect the files, applying the changes this copy needs.
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-up-')), files = new Map(), hits = t.replace?.map(() => 0) ?? [];
  try {
    for (const g of t.files) for (const f of fs.globSync(g, { cwd: t.from })) { const r = f.split(path.sep).join('/'); if (fs.statSync(path.join(t.from, f)).isFile() && !(t.skip ?? []).some(s => path.matchesGlob(r, s))) files.set(r, null); }
    for (const r of files.keys()) {
      let b = fs.readFileSync(path.join(t.from, r));
      if (TEXT.test(r) && t.replace) { const a = b.toString('utf8'); let s = a; t.replace.forEach((x, i) => { if (path.matchesGlob(r, x.in)) s = s.replace(new RegExp(x.find, 'g'), (...m) => { hits[i]++; return x.with.replace(/\$(\d)/g, (_, n) => m[n] ?? ''); }); }); if (s !== a) b = Buffer.from(s); }
      fs.mkdirSync(path.dirname(path.join(stage, r)), { recursive: true }); fs.writeFileSync(path.join(stage, r), b); files.set(r, md5(b));
    }
    const lost = (t.replace ?? []).filter((x, i) => !hits[i]); if (lost.length) throw new Stop(`Not uploaded: this needed change matched nothing, so the copy would be wrong:\n  ${lost.map(x => `${x.in}: ${x.find}`).join('\n  ')}`);
    for (const x of t.must ?? []) { if (!fs.readFileSync(path.join(stage, x.in), 'utf8').includes(x.has)) throw new Stop(`Not uploaded: ${x.in} must contain ${x.has}`); }
    if (!files.size) throw new Stop('No files matched.');

    // 2. Compare with the server, and notice edits made there by someone else.
    const list = [...files.keys()].sort(), r = await ssh(t.ssh, `cd "$HOME"/${q(t.to)} || exit 9\nwhile IFS= read -r f; do [ -f "$f" ] && md5sum -- "$f"; done <<'LIST'\n${list.join('\n')}\nLIST\nexit 0\n`);
    if (r.code) throw new Stop(`Could not read the server: ${r.err.trim().split('\n').pop() || `exit ${r.code}`}`);
    const server = new Map(r.out.split('\n').filter(Boolean).map(l => [l.slice(34), l.slice(0, 32)])), todo = list.filter(f => server.get(f) !== files.get(f));
    const state = path.join(HERE, 'state', `${site.name}-${name}.json`); let last = null; try { last = JSON.parse(fs.readFileSync(state, 'utf8')); } catch { /* first time */ }
    const save = () => { fs.mkdirSync(path.dirname(state), { recursive: true }); fs.writeFileSync(state, JSON.stringify(Object.fromEntries(files))); };
    if (!todo.length) { if (!o.dry) save(); console.log(`Nothing to upload: all ${files.size} files are already the same.`); return true; }
    const edited = todo.filter(f => server.has(f) && (!last || (last[f] && last[f] !== server.get(f)) || !last[f]));
    const brief = (l, n = 12) => l.slice(0, n).join(', ') + (l.length > n ? ` +${l.length - n} more` : '');
    console.log(`${todo.length} of ${files.size} files to upload: ${brief(todo)}`);
    if (edited.length && !o.over) { console.log(`${last ? 'CHANGED ON THE SERVER since the last upload' : 'First upload with this tool, so I cannot tell who changed these on the server'}: ${brief(edited)}\nLook at them first. To replace them anyway add --over.`); return !!o.dry; }

    // 3. Check the code before it leaves this computer.
    const php = site.php ?? 'php', wrong = [], queue = todo.filter(f => /\.(php|m?js)$/.test(f));
    await Promise.all(Array.from({ length: 4 }, async () => { for (let f; (f = queue.shift());) {
      const file = path.join(stage, f), code = fs.readFileSync(file, 'utf8');
      const c = f.endsWith('.php') ? await run(php, ['-l', file]) : await run('node', [...(/^\s*(import|export)\b/m.test(code) ? ['--input-type=module'] : []), '--check', '-'], { input: code });
      if (c.code) wrong.push(`${f}: ${(c.out + c.err).trim().split('\n').find(l => /error/i.test(l)) ?? 'failed'}`);
    } }));
    if (wrong.length) throw new Stop(`Not uploaded, code errors:\n  ${wrong.join('\n  ')}`);
    if (o.dry) { console.log('Trial only: nothing uploaded.'); return true; }

    // 4. Send to a side folder, back up, then move into place: pages last, so none opens before its design is there.
    const order = [...todo.filter(f => !f.endsWith('.html')), ...todo.filter(f => f.endsWith('.html'))], id = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(stage, '.ts-list'), order.join('\n') + '\n');
    const tar = await run(BASH, ['-c', 'tar czf - -T .ts-list .ts-list | base64'], { cwd: stage, env: { COPYFILE_DISABLE: '1' } }); if (tar.code) throw new Stop(`Could not pack: ${tar.err}`);
    const side = `.ts/new-${id}`, sent = await ssh(t.ssh, `umask 077; mkdir -p "$HOME/${side}" && base64 -d | tar xzf - -C "$HOME/${side}"`, tar.out); if (sent.code) throw new Stop(`Upload stopped, website unchanged: ${sent.err.trim()}`);
    const put = await ssh(t.ssh, `set -e
N="$HOME/${side}"; D="$HOME"/${q(t.to)}; B="$HOME/.ts/backup/${site.name}-${name}"; mkdir -p "$B"; cd "$D"
: > "$N/.had"; : > "$N/.added"
while IFS= read -r f; do if [ -f "$f" ]; then echo "$f" >> "$N/.had"; else echo "$f" >> "$N/.added"; fi; done < "$N/.ts-list"
cp "$N/.added" "$B/${id}.added"; (cd "$N"; while IFS= read -r f; do md5sum -- "$f"; done < .ts-list) > "$B/${id}.sums"; tar czf "$B/${id}.tgz" -T "$N/.had"
while IFS= read -r f; do mkdir -p "$(dirname "$f")"; chmod 644 "$N/$f"; mv -f "$N/$f" "$f"; done < "$N/.ts-list"
rm -rf "$N"; ls -1t "$B"/*.tgz | tail -n +11 | while IFS= read -r x; do rm -f "$x" "\${x%.tgz}.added" "\${x%.tgz}.sums"; done
while IFS= read -r f; do md5sum -- "$f"; done <<'LIST'
${order.join('\n')}
LIST
`);
    if (put.code) throw new Stop(`FAILED while moving files into place. Run with --undo. ${put.err.trim()}`);
    const after = new Map(put.out.split('\n').filter(Boolean).map(l => [l.slice(34), l.slice(0, 32)])), off = order.filter(f => after.get(f) !== files.get(f));
    save(); if (off.length) { console.log(`PROBLEM: not the same on the server: ${brief(off)}`); return false; }
    return finish(t, `uploaded ${order.length} files, backup kept`);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}
async function finish(t, what) {
  const p = await pages(t.address, t.pages); console.log(p.bad.length ? `${what}, BUT THE WEBSITE HAS FAULTS:\n  ${p.bad.slice(0, 8).join('\n  ')}` : `OK: ${what}. ${p.pages} pages and ${p.files} files open correctly at ${t.address}`); return !p.bad.length;
}
async function undo(site, name, t, o) {
  // Changes nothing with --dry, or when a file is neither what was uploaded nor what was there before: someone edited it since.
  const r = await ssh(t.ssh, `set -e
B="$HOME/.ts/backup/${site.name}-${name}"; L=$(ls -1t "$B"/*.tgz 2>/dev/null | head -1); [ -n "$L" ] || { echo none; exit 0; }
E="\${L%.tgz}"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; cd "$HOME"/${q(t.to)}; stop=
if [ -f "$E.sums" ]; then
  tar xzf "$L" -C "$T"
  while IFS= read -r l; do f="\${l:34}"; [ -f "$f" ] || continue
    now=$(md5sum < "$f"); now="\${now:0:32}"; if [ "$now" = "\${l:0:32}" ]; then continue; fi
    if [ -f "$T/$f" ]; then old=$(md5sum < "$T/$f"); if [ "\${old:0:32}" = "$now" ]; then continue; fi; fi
    echo "edited: $f"; stop=1
  done < "$E.sums"
else echo unknown; stop=1; fi
if [ -n "${o.dry ? 1 : ''}" ]; then tar tzf "$L" | sed 's/^/would put back: /'; sed -n 's/^./would remove: &/p' "$E.added"; exit 0; fi
if [ -n "$stop" ] && [ -z "${o.over ? 1 : ''}" ]; then echo stopped; exit 0; fi
tar xzf "$L"; while IFS= read -r f; do [ -n "$f" ] && rm -f -- "$f"; done < "$E.added"
echo "done: $(tar tzf "$L" | wc -l) files put back, $(wc -l < "$E.added") new files removed"
mv "$L" "$L.used"; mv "$E.added" "$E.added.used"; rm -f "$E.sums"
`);
  if (r.code) throw new Stop(`Undo failed: ${r.err.trim()}`); const out = r.out.trim().split('\n'); if (out[0] === 'none') throw new Stop('There is no backup to go back to.');
  const edited = out.filter(l => l.startsWith('edited: ')).map(l => l.slice(8)), unknown = out.includes('unknown'), stopped = out.includes('stopped');
  if ((edited.length || unknown) && (stopped || o.dry)) console.log(`${unknown ? 'This backup is from an older version of this tool, so I cannot tell whether someone changed these files on the server since.' : `CHANGED ON THE SERVER since the last upload: ${edited.join(', ')}`}\nLook first. To undo anyway and lose those changes add --over.`);
  if (o.dry) { console.log(`${out.filter(l => l.startsWith('would ')).join('\n')}\nTrial only: nothing undone.`); return true; }
  if (stopped) { console.log('Nothing undone.'); return false; }
  fs.rmSync(path.join(HERE, 'state', `${site.name}-${name}.json`), { force: true }); return finish(t, `undone: ${out.at(-1).slice(6)}`);
}
