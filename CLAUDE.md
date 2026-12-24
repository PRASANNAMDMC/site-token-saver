# Token Saver
One command instead of many steps, with short answers. For all the owner's websites: anything about one website goes in `sites/<name>.json` or `health/<name>.php`, never in the main code. Run from this folder.

- `node ts.js up <website> <where>`: compares, checks code, backs up on the server, uploads only what changed, opens the pages. `--dry` shows what would go. `--undo` puts the last backup back, and `--undo --dry` shows what that would change. Both stop if someone edited the server: look at that file first, `--over` replaces it.
- `node ts.js test <website> [names]`: saved tests together; prints only failures.
- `node ts.js map <website> [word or folder]`: where a function, id, class, table or action is. Use it before reading files.
- `node ts.js health <website>`: pages, certificate, error log, database counts. Reads only.
- `node ts.js parts [name] [folder]`: tested parts to copy into another website. Never overwrites.
- `node usage.js [--days 30] [--project name]`: where tokens went, weighted by official prices.
- Looks on phones and computers: Device Lab, in the folder beside this one (read its CLAUDE.md).

## Live websites
A place marked `live` needs `--live-ok`. Add it only after the owner said yes in that chat, or where their saved rule already allows it. `rule` in the site file says which.

## Adding a website
Copy the closest file in `sites/`. `uploads.<where>`: either `script` (the project's own upload script) or `ssh`, `to`, `from`, `files`, and optional `skip`, `replace` (changes this copy needs; a rule that matches nothing stops the upload), `must`. Never list `.htaccess`, settings, databases or uploads. `test`: `address`, `pages`, `server`, `commands`, `journeys` (steps: open, file+with, tap, tick, type+text, copy+to, see, page). `ssh` can be `local:<folder>` to practise on this computer. Run `--dry` first. Journeys that place orders belong on an offline copy only.

## Working rules that save tokens
1. Search with `map` first, then read only the lines needed. Do not print whole files or read a file again unless it changed.
2. Put several small steps in one command and print only the result that matters.
3. Use text checks before pictures. Open one small picture instead of many.
4. Never skip a needed test or check to save tokens.

`remind.js` (Stop hook for chats over 200k tokens) is not switched on.
