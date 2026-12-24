# Token Saver

One command instead of many steps, with short answers. Made for people who look after websites with an AI coding assistant and want it to use fewer tokens. It also works well by hand.

| Command | What it does |
|---|---|
| `node ts.js up <website> <where>` | Compares with the server, checks the code, backs up, uploads only what changed, then opens the pages. `--dry` only shows, `--undo` goes back |
| `node ts.js test <website>` | Runs the website's saved tests together and prints only failures |
| `node ts.js map <website> [word]` | Finds where a function, id, class or table is, without printing whole files |
| `node ts.js health <website>` | Pages, security certificate, error log and your own counts. Reads only |
| `node ts.js parts [name] [folder]` | Copies your own ready-made parts into another website |
| `node usage.js` | Shows where your Claude Code tokens went |

`usage.js` reads the chat records on your computer and sends nothing anywhere.

## Set up

Needs [Node.js](https://nodejs.org) 22.20 or newer. There is nothing to install.

1. Copy `sites/example.json` to `sites/my-site.json` and fill it in.
2. Run `node ts.js up my-site test --dry` to see what would happen.

Uploading needs `ssh` with a key (no password question) to a Linux server, and `bash` on your computer (Git Bash on Windows). PHP files are checked only if you have PHP.

Saved customer steps in a real browser need [Device Lab](https://github.com/PRASANNAMDMC/device-lab) in the folder beside this one, or `DEVICE_LAB` set to its folder.

Your site files, parts, health checks and records stay out of git.

## Safety

- Only the files you list are ever touched. Never list settings, databases or uploads.
- A place marked `"live": true` needs `--live-ok`.
- It stops if someone changed a file on the server since the last upload. `--undo` does too. `--over` goes ahead anyway.
- It stops if the code has errors, or if a change your copy needs matched nothing.
- The last 10 uploads are backed up on the server in `~/.ts/backup`. Websites that use their own upload `script` need their own backup.

To practise without a server, write `"ssh": "local:/some/folder"`.

**Site files can run commands on your computer and server. Use only ones you wrote or checked.**

## With an AI coding assistant

`CLAUDE.md` tells Claude Code how to use it. `remind.js` is an optional Claude Code `Stop` hook that tells you when a chat has grown large.

## Test the tool itself

```sh
npm test
```

MIT licence.
