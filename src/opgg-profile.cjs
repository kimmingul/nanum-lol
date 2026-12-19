const { parse } = require('node-html-parser');

const tiers = new Set(['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER']);
const divisions = ['', 'I', 'II', 'III', 'IV'];
const solo = 'option[value="SOLORANKED"][selected]';

function currentRank(section) {
  // The same card can also contain peak rank, previous splits and their LP.
  const label = section?.querySelector('strong');
  if (!label) return;
  const name = label.text.trim().toUpperCase();
  if (name === 'UNRANKED') return { tier: name };
  const [, tier, digit] = /^([A-Z]+)(?: ([1-4]))?$/.exec(name) ?? [];
  if (!tiers.has(tier)) return;
  const lp = /^([\d,]+)\s*LP$/.exec(label.nextElementSibling?.text.trim());
  const record = section.querySelectorAll('span').map(span => /^([\d,]+)W\s*([\d,]+)L$/.exec(span.text.trim())).find(Boolean);
  if (!lp || !record) return;
  return {
    tier, division: digit ? divisions[digit] : '', leaguePoints: Number(lp[1].replaceAll(',', '')),
    wins: Number(record[1].replaceAll(',', '')), losses: Number(record[2].replaceAll(',', '')),
  };
}

function seasonChampions(page) {
  const section = page.querySelectorAll('section').find(node => /most-played champions$/i.test(node.querySelector('h3')?.text.trim()));
  if (!section?.querySelector(`select ${solo}`)) return;
  const champions = [];
  for (const row of section.querySelectorAll('li')) {
    const src = row.querySelector('img')?.getAttribute('src');
    const id = /\/champion\/([a-z0-9]+)\.png(?:\?|$)/i.exec(src)?.[1];
    if (!id) continue;
    const record = row.querySelectorAll('[data-tooltip-content]').map(node =>
      /^(\d+)W\s*\/\s*(\d+)L$/.exec(node.getAttribute('data-tooltip-content'))).find(Boolean);
    if (!record) return; // An incomplete list cannot establish that a champion is absent.
    const kda = row.querySelectorAll('span').find(span => /^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?){2}$/.test(span.text.trim()));
    champions.push({ id, wins: Number(record[1]), losses: Number(record[2]), kda: kda?.text.trim() });
  }
  return champions.length ? champions : undefined;
}

function parseProfile(html, id) {
  // Parse inert HTML only. Never load page scripts, resources or client-side endpoints.
  const page = parse(html);
  const identity = page.querySelector('h1')?.text.trim();
  if (identity?.normalize().toLowerCase() !== id.normalize().toLowerCase() || !page.querySelector(`#gameTypeMobile ${solo}`)) return;
  const avatar = page.querySelector('img[src*="/profile_icons/"]');
  const level = avatar?.nextElementSibling?.text.trim();
  const soloRank = currentRank(page.querySelector('aside > section'));
  const champions = seasonChampions(page);
  if (!soloRank && !champions) return;
  return { level: /^\d+$/.test(level) ? Number(level) : undefined, soloRank, champions };
}

module.exports = { parseProfile };
