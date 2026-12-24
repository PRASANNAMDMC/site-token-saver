// Checks uploading, its safety stops and undo against a practice server on this computer.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'token-saver-')).split(path.sep).join('/');
const tool = `${tmp}/tool`, src = `${tmp}/src`, web = `${tmp}/home/web`, put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, get = f => fs.readFileSync(f, 'utf8');
fs.mkdirSync(tool); for (const f of fs.readdirSync(root)) if (/\.js$|^package\.json$/.test(f)) fs.copyFileSync(path.join(root, f), `${tool}/${f}`);
const server = http.createServer((q, r) => { const f = path.join(web, q.url === '/' ? 'index.html' : decodeURIComponent(q.url)); if (fs.existsSync(f)) { r.end(fs.readFileSync(f)); } else { r.writeHead(404); r.end(); } });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const address = `http://127.0.0.1:${server.address().port}/`;
put(`${tool}/sites/demo.json`, JSON.stringify({ folder: src, uploads: {
  test: { address, pages: [''], ssh: `local:${tmp}/home`, to: 'web', from: src, files: ['*.html', '*.js', 'a b/*'], replace: [{ in: '*.html', find: 'LIVE', with: 'TEST' }] },
  live: { live: true, rule: 'Ask first.', script: 'echo ran > ran.txt', from: tmp, address } }, health: { address, pages: [''], ssh: `local:${tmp}/home`, log: 'error.log' } }));
put(`${src}/index.html`, '<h1>new LIVE</h1><script src="x.js"></script>'); put(`${src}/x.js`, 'function hello() { return 1; }\n'); put(`${src}/a b/c d.txt`, 'hi');
put(`${web}/index.html`, '<h1>old</h1>'); put(`${web}/x.js`, 'let a = 0;\n'); put(`${web}/other.txt`, 'keep');
const ts = (...a) => new Promise(done => { const p = spawn(process.execPath, ['ts.js', ...a], { cwd: tool }); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => done({ code, out })); });
let failed = 0; const check = (name, ok, r) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) { failed++; console.log(r?.out ?? ''); } };
try {
  let r = await ts('up', 'demo', 'live'); check('live needs permission', r.code === 2 && !fs.existsSync(`${tmp}/ran.txt`), r);
  r = await ts('up', 'demo', 'test'); check('first upload asks before replacing', r.code === 1 && get(`${web}/index.html`) === '<h1>old</h1>', r);
  r = await ts('up', 'demo', 'test', '--over'); check('uploads, with the changes this copy needs', r.code === 0 && get(`${web}/index.html`).includes('new TEST') && get(`${web}/a b/c d.txt`) === 'hi', r);
  r = await ts('up', 'demo', 'test'); check('knows when nothing changed', r.code === 0 && r.out.includes('Nothing to upload'), r);
  fs.appendFileSync(`${web}/x.js`, '// someone else\n'); put(`${src}/x.js`, 'let a = 2;\n');
  r = await ts('up', 'demo', 'test'); check("never replaces someone else's edit", r.code === 1 && get(`${web}/x.js`).includes('someone else'), r);
  put(`${src}/x.js`, 'let a = ;\n'); r = await ts('up', 'demo', 'test', '--over'); check('stops broken code', r.code === 2 && r.out.includes('SyntaxError'), r);
  r = await ts('up', 'demo', 'test', '--undo', '--dry'); check('undo with --dry only shows', r.code === 0 && /CHANGED ON THE SERVER.*x\.js/.test(r.out) && !/CHANGED.*index\.html/.test(r.out) && r.out.includes('would put back: index.html') && r.out.includes('would remove: a b/c d.txt') && r.out.includes('nothing undone') && get(`${web}/index.html`).includes('new TEST') && get(`${web}/x.js`).includes('someone else') && fs.existsSync(`${web}/a b/c d.txt`) && fs.existsSync(`${tool}/state/demo-test.json`), r);
  r = await ts('up', 'demo', 'test', '--undo'); check("undo stops on someone else's edit", r.code === 1 && /CHANGED ON THE SERVER.*x\.js/.test(r.out) && get(`${web}/x.js`).includes('someone else') && get(`${web}/index.html`).includes('new TEST') && fs.existsSync(`${web}/a b/c d.txt`), r);
  r = await ts('up', 'demo', 'test', '--undo', '--over'); check('undo puts everything back', r.code === 0 && get(`${web}/index.html`) === '<h1>old</h1>' && get(`${web}/x.js`) === 'let a = 0;\n' && !fs.existsSync(`${web}/a b/c d.txt`) && get(`${web}/other.txt`) === 'keep', r);
  put(`${src}/x.js`, '\nfunction hello() { return 1; }\n'); r = await ts('up', 'demo', 'test', '--over'); const first = r.code; put(`${src}/x.js`, '\nfunction hello() { return 2; }\n'); r = await ts('up', 'demo', 'test');
  check('uploads twice', first === 0 && r.code === 0, r); r = await ts('up', 'demo', 'test', '--undo'); const one = get(`${web}/x.js`).includes('return 1'); r = await ts('up', 'demo', 'test', '--undo');
  check('undoes two uploads without --over when nobody edited', one && r.code === 0 && get(`${web}/x.js`) === 'let a = 0;\n' && get(`${web}/index.html`) === '<h1>old</h1>', r);
  r = await ts('up', 'demo', 'test', '--over'); const kept = `${tmp}/home/.ts/backup/demo-test`; for (const n of fs.readdirSync(kept)) if (n.endsWith('.sums')) fs.rmSync(`${kept}/${n}`);
  r = await ts('up', 'demo', 'test', '--undo'); check('undo asks when the backup has no record of the upload', r.code === 1 && r.out.includes('older version') && get(`${web}/index.html`).includes('new TEST'), r);
  r = await ts('map', 'demo', 'hello'); check('finds where code is', r.out.includes('x.js:2:'), r);
  const d = new Date(), two = n => String(n).padStart(2, '0'), [wd, mon] = d.toDateString().split(' '), y = d.getFullYear(), dd = two(d.getDate()), mm = two(d.getMonth() + 1);
  put(`${tmp}/home/error.log`, [`[${dd}-${mon}-${y} 08:00:00 UTC] PHP`, `[${wd} ${mon} ${dd} 08:00:00.123456 ${y}] [error] Apache`, `${y}/${mm}/${dd} 08:00:00 [error] nginx`, `${y}-${mm}-${dd} 08:00:00 plain`, `[${y}-${mm}-${dd} 08:00:00] a@b.com`, '[01-Jan-2020 08:00:00 UTC] old', 'no date', ''].join('\n'));
  r = await ts('health', 'demo'); check('health check, with every common log date', r.code === 0 && r.out.includes('All well') && r.out.includes('error log: 5 lines') && r.out.includes('EMAIL'), r);
  fs.rmSync(`${tmp}/home/error.log`); put(`${tmp}/home/error.log`, 'no date\n'); r = await ts('health', 'demo'); check('health check with a quiet log', r.code === 0 && r.out.includes('error log: 0 lines'), r);
  const { certFault } = await import(pathToFileURL(`${tool}/health.js`)); check('warns up to the last day of a certificate', /within a day/.test(certFault(0)) && /in 1 day$/.test(certFault(1)) && /13 days/.test(certFault(13)) && !certFault(14) && /could not/.test(certFault(null)) && !certFault(undefined));
  r = await ts('parts'); check('explains missing parts', r.code === 2 && r.out.includes('parts.example.json'), r);
  const u = spawnSync(process.execPath, ['usage.js'], { cwd: tool, env: { ...process.env, CLAUDE_CONFIG_DIR: `${tmp}/none` }, encoding: 'utf8' }); check('usage without any chats', u.status === 0 && u.stdout.includes('No Claude Code chats'), { out: u.stdout + u.stderr });
} finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? `${failed} failed` : 'All passed'); process.exitCode = failed ? 1 : 0;
