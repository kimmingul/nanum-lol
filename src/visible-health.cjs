const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const axios = require('axios');
const { nativeImage } = require('electron');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

function visibleHealthWorker() {
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const bootstrap = "$ErrorActionPreference='Stop'; & ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))))";
  const source = readFileSync(join(__dirname, 'visible-health.ps1')).toString('base64');
  const child = spawn(shell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(bootstrap, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = createInterface({ input: child.stdout });
  let ready = false, pending, started = 0;
  let roster = '', portraits, portraitsSent = false;

  function updatePortraits(card) {
    const allies = card?.team?.allies.filter(row => !row.self) ?? [];
    const version = card?.version;
    if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) return;
    const key = JSON.stringify([version, allies.map(row => row.championId).sort()]);
    if (key === roster) return;
    roster = key;
    portraits = [];
    portraitsSent = false;
    void Promise.all(allies.map(async ({ championId, observedName }) => {
      if (!/^\w+$/.test(championId ?? '') || !observedName) return null;
      try {
        const { data } = await axios.get(`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${championId}.png`, {
          responseType: 'arraybuffer', timeout: 4500, maxRedirects: 0, maxContentLength: 256 * 1024,
        });
        const image = nativeImage.createFromBuffer(Buffer.from(data));
        if (image.isEmpty()) return null;
        return { name: observedName, image: image.resize({ width: 120, height: 120, quality: 'best' }).toJPEG(90).toString('base64') };
      } catch { return null; }
    })).then(result => {
      if (roster !== key) return;
      // A partial catalog could misidentify a missing champion as one of the available references.
      portraits = result.every(Boolean) ? result : [];
      portraitsSent = false;
    });
  }
  lines.on('line', line => {
    let result;
    try { result = JSON.parse(line); } catch { return; }
    if (result.ready) { ready = true; return; }
    if (!pending) return;
    const receive = pending;
    pending = undefined;
    if (Array.isArray(result) && Date.now() - started < 1400) receive(result);
  });
  child.stderr.on('data', bytes => console.warn('Screen health:', bytes.toString().trim()));
  child.on('error', error => console.warn('Screen health unavailable:', error.message));
  child.stdin.on('error', () => { ready = false; });
  child.on('exit', () => { ready = false; pending = undefined; });
  child.stdin.write(`${source}\n`);
  return {
    sample(rect, card, receive) {
      if (!ready || pending) return;
      updatePortraits(card);
      const { left: x, top: y, right, bottom } = rect;
      const width = right - x, height = bottom - y;
      if (width < 400 || height < 300 || width * height > 12_000_000) return;
      pending = receive;
      started = Date.now();
      child.stdin.write(`${JSON.stringify({
        x, y, width, height, maxHealth: card?.maxHealth, portraits: portraitsSent ? undefined : portraits,
      })}\n`);
      portraitsSent = true;
    },
    dispose() { child.stdin.end(); child.kill(); },
  };
}

module.exports = { visibleHealthWorker };
