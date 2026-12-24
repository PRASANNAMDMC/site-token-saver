#!/usr/bin/env node
// Claude Code "Stop" hook: tells the person (not Claude, so it costs no tokens) when a chat has grown large.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const LIMIT = 200_000, STEP = 100_000, STATE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reminded.json');
try {
  const { transcript_path: file, session_id: id } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const size = fs.statSync(file).size, len = Math.min(size, 600_000), buf = Buffer.alloc(len), fd = fs.openSync(file, 'r');
  fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd);
  let ctx = 0;
  for (const line of buf.toString('utf8').split('\n').reverse()) {
    if (!line.includes('"usage"')) continue;
    try { const d = JSON.parse(line), u = d.message?.usage; if (d.type === 'assistant' && !d.isSidechain && u) { ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0); if (ctx) break; } } catch { /* cut line */ }
  }
  let seen = {}; try { seen = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { /* first time */ }
  const level = ctx < LIMIT ? 0 : 1 + Math.floor((ctx - LIMIT) / STEP);
  if (level > (seen[id] ?? 0)) console.log(JSON.stringify({ systemMessage: `This chat is large (about ${Math.round(ctx / 1000)}k tokens), so every step costs more. For a different job, start a new chat.` }));
  if (level !== (seen[id] ?? 0)) { seen[id] = level; fs.writeFileSync(STATE, JSON.stringify(Object.fromEntries(Object.entries(seen).slice(-200)))); }
} catch { /* never get in the way of Claude Code */ }
