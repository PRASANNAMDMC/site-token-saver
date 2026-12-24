// Runs a website's saved tests together and prints only what failed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { BASH, LAB, Stop, run, pages } from './common.js';
const isUp = async u => { try { await fetch(u, { signal: AbortSignal.timeout(3000) }); return true; } catch { return false; } };

export async function test(site, only) {
  const jobs = [], t = site.test ?? {}, started = []; const add = (name, fn) => { if (!only || only.split(',').includes(name)) jobs.push([name, fn]); };
  if (t.address) add('pages', async () => { const p = await pages(t.address, t.pages); return [!p.bad.length, `${p.pages} pages, ${p.files} files`, p.bad]; });
  for (const c of t.commands ?? []) add(c.name, async () => {
    const r = await run(BASH, ['-c', c.run], { cwd: c.in, timeout: (c.seconds ?? 90) * 1000 }), lines = (r.out + '\n' + r.err).split('\n').map(l => l.trim()).filter(Boolean);
    const said = !c.expect || new RegExp(c.expect).test(r.out); return [!r.code && said, lines.at(-1)?.slice(0, 100) ?? '', [...lines.filter(l => /FAIL|error|Traceback|Fatal|stopped after/i.test(l)), ...(said ? [] : [`did not say: ${c.expect}`])]];
  });
  for (const j of t.journeys ?? []) add(j.name, () => journey(t, j));
  if (!jobs.length) throw new Stop(only ? `No such test. Known: ${['pages', ...(t.commands ?? []), ...(t.journeys ?? [])].map(x => x.name ?? x).join(', ')}` : 'This website has no saved tests.');
  try {
    if (t.server && !await isUp(t.address)) {
      const p = spawn(t.server[0], t.server.slice(1), { stdio: 'ignore', windowsHide: true }); p.on('error', () => {}); started.push(p);
      for (let i = 0; i < 20 && !await isUp(t.address); i++) await new Promise(r => setTimeout(r, 250));
      if (!await isUp(t.address)) throw new Stop(`The offline copy did not start: ${t.address}`);
    }
    let bad = 0; const queue = [...jobs];
    await Promise.all([0, 1, 2].map(async () => { for (let j; (j = queue.shift());) { let r; try { r = await j[1](); } catch (e) { r = [false, '', [e.message.split('\n')[0]]]; } if (!r[0]) bad++; console.log(`${r[0] ? 'ok  ' : 'FAIL'} ${j[0]}${r[1] ? ': ' + r[1] : ''}${r[0] ? '' : '\n     ' + r[2].slice(0, 6).map(x => x.slice(0, 180)).join('\n     ')}`); } }));
    console.log(bad ? `${bad} of ${jobs.length} failed` : `All ${jobs.length} passed`); return !bad;
  } finally { for (const p of started) p.kill(); }
}

/** Saved customer steps, done in a real browser as an iPhone and as an Android phone. */
async function journey(t, j) {
  let pw; try { pw = createRequire(path.join(LAB, 'x.js'))('playwright'); } catch { throw new Error(`Customer steps need Device Lab, installed at ${LAB} (or set DEVICE_LAB to its folder)`); }
  const kinds = { iphone: ['webkit', 'iPhone 13'], android: ['chromium', 'Pixel 7'] }, bad = [];
  await Promise.all((j.on ?? ['iphone', 'android']).map(async k => {
    const [engine, device] = kinds[k], b = await pw[engine].launch(); let at = 'start';
    try {
      const c = await b.newContext({ ...pw.devices[device] }), p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message.split('\n')[0])); p.setDefaultTimeout((j.seconds ?? 15) * 1000);
      try {
        for (const s of j.steps) {
          at = JSON.stringify(s);
          if (s.open !== undefined) await p.goto(new URL(s.open, t.address).href);
          else if (s.file) await p.setInputFiles(s.file, path.resolve(t.folder ?? '.', s.with));
          else if (s.tap) await p.locator(s.tap).first().tap();
          else if (s.tick) await p.locator(s.tick).first().check();
          else if (s.type) await p.fill(s.type, s.text.replace('{random}', Date.now().toString(36) + k));
          else if (s.copy) await p.fill(s.to, (await p.locator(s.copy).first().innerText()).trim());
          else if (s.see) await p.locator(s.see).first().waitFor({ state: 'visible' });
          else if (s.page) await p.waitForURL(new RegExp(s.page));
          else throw new Error('unknown step');
        }
        if (errors.length) bad.push(`${k}: page error ${errors[0]}`);
      } catch (e) { const f = path.join(os.tmpdir(), `ts-${j.name}-${k}.jpg`); await p.screenshot({ path: f, type: 'jpeg', quality: 60 }).catch(() => {}); bad.push(`${k} stopped at ${at}: ${e.message.split('\n')[0]}`, `picture: ${f}`); }
    } finally { await b.close(); }
  }));
  return [!bad.length, `${j.steps.length} steps on ${(j.on ?? ['iphone', 'android']).join(' and ')}`, bad];
}
