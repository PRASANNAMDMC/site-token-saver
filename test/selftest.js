// Checks uploading, its safety stops and undo against a practice server on this computer.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'token-saver-')).split(path.sep).join('/');
const tool = `${tmp}/tool`, src = `${tmp}/src`, web = `${tmp}/home/web`, put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, get = f => fs.readFileSync(f, 'utf8');
fs.mkdirSync(tool); for (const f of fs.readdirSync(root)) if (/\.js$|^package\.json$/.test(f)) fs.copyFileSync(path.join(root, f), `${tool}/${f}`);
const server = http.createServer((q, r) => { const f = path.join(web, q.url === '/' ? 'index.html' : decodeURIComponent(q.url)); if (fs.existsSync(f)) { r.end(fs.readFileSync(f)); } else { r.writeHead(404); r.end(); } });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const address = `http://127.0.0.1:${server.address().port}/`;
put(`${tool}/sites/demo.json`, JSON.stringify({ folder: src, uploads: {
  test: { address, pages: [''], ssh: `local:${tmp}/home`, to: 'web', from: src, files: ['*.html', '*.js', 'a b/*'], replace: [{ in: '*.html', find: 'LIVE', with: 'TEST' }] },
  live: { live: true, rule: 'Ask first.', script: 'echo ran > ran.txt', from: tmp, address } }, health: { address, pages: [''] } }));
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
  r = await ts('up', 'demo', 'test', '--undo', '--dry'); check('undo with --dry only shows', r.code === 0 && r.out.includes('would put back: index.html') && r.out.includes('would remove: a b/c d.txt') && r.out.includes('nothing undone') && get(`${web}/index.html`).includes('new TEST') && get(`${web}/x.js`).includes('someone else') && fs.existsSync(`${web}/a b/c d.txt`) && fs.existsSync(`${tool}/state/demo-test.json`), r);
  r = await ts('up', 'demo', 'test', '--undo'); check('undo puts everything back', r.code === 0 && get(`${web}/index.html`) === '<h1>old</h1>' && get(`${web}/x.js`) === 'let a = 0;\n' && !fs.existsSync(`${web}/a b/c d.txt`) && get(`${web}/other.txt`) === 'keep', r);
  put(`${src}/x.js`, '\nfunction hello() { return 1; }\n'); r = await ts('map', 'demo', 'hello'); check('finds where code is', r.out.includes('x.js:2:'), r);
  r = await ts('health', 'demo'); check('health check', r.code === 0 && r.out.includes('All well'), r);
  r = await ts('parts'); check('explains missing parts', r.code === 2 && r.out.includes('parts.example.json'), r);
  const u = spawnSync(process.execPath, ['usage.js'], { cwd: tool, env: { ...process.env, CLAUDE_CONFIG_DIR: `${tmp}/none` }, encoding: 'utf8' }); check('usage without any chats', u.status === 0 && u.stdout.includes('No Claude Code chats'), { out: u.stdout + u.stderr });
} finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? `${failed} failed` : 'All passed'); process.exitCode = failed ? 1 : 0;
