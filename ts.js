#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { site, names, Stop } from './common.js';
const HELP = `Token Saver: one command instead of many steps
  node ts.js up <website> <where> [--dry] [--over] [--undo] [--live-ok]   upload safely
  node ts.js test <website> [name,name]      run its saved tests
  node ts.js map <website> [word or folder]  find where something is
  node ts.js health <website>                is the live website well (reads only)
  node ts.js parts [name] [folder]           ready-made parts
  node usage.js                              where tokens went
Websites: ${names().join(', ')}`;
try {
  const b = { type: 'boolean' }, { values: o, positionals: [cmd, name, x] } = parseArgs({ allowPositionals: true, options: { dry: b, over: b, undo: b, 'live-ok': b, help: b } });
  const go = { up: async () => (await import('./up.js')).up(site(name), x, o), test: async () => (await import('./test.js')).test(site(name), x), map: async () => (await import('./map.js')).map(site(name), x), health: async () => (await import('./health.js')).health(site(name)), parts: async () => (await import('./parts.js')).parts(name, x) }[cmd];
  if (!go || o.help) { console.log(HELP); process.exitCode = o.help ? 0 : 2; } else process.exitCode = await go() ? 0 : 1;
} catch (e) { console.error(e instanceof Stop ? e.message : e.stack); process.exitCode = 2; }
