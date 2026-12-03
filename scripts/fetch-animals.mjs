// Pulls adoptable dogs and cats near a postal code from the RescueGroups.org v5 API
// and writes them to data/animals.json for the site to read.
// Runs nightly in GitHub Actions. The API key comes from the RESCUEGROUPS_API_KEY secret
// and never appears in the site or the repository.

import { mkdir, writeFile } from 'node:fs/promises';

const KEY = process.env.RESCUEGROUPS_API_KEY;
const POSTAL = process.env.SEARCH_POSTAL || '40202';
const MILES = Number(process.env.SEARCH_MILES || 100);
const PER_SPECIES = Number(process.env.MAX_PER_SPECIES || 250);
const BASE = 'https://api.rescuegroups.org/v5/public/animals/search/available';

if (!KEY) {
  console.log('RESCUEGROUPS_API_KEY is not set yet. Skipping; the site keeps its current data.');
  process.exit(0);
}

const decode = s => String(s ?? '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/<\/?(br|p|div|li)[^>]*>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n !== 0 ? Math.round(n * 1000) / 1000 : null; };
const yes = v => v === true || /^(yes|true|1)$/i.test(String(v ?? ''));
const hoursSince = d => { const t = Date.parse(d); return Number.isFinite(t) ? Math.max(0, (Date.now() - t) / 36e5) : null; };

async function page(species, n) {
  const url = `${BASE}/${species}/haspic/?include=pictures,orgs&limit=100&page=${n}&sort=-animals.updatedDate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: KEY, 'Content-Type': 'application/vnd.api+json' },
    body: JSON.stringify({ data: { filterRadius: { miles: MILES, postalcode: POSTAL } } }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`RescueGroups returned HTTP ${res.status} for ${species}: ${text.slice(0, 300)}`);
  // A rejected key comes back as HTTP 200 with an empty body.
  if (!text.trim()) throw new Error('RescueGroups returned an empty response. The API key may be invalid or not yet active.');
  return JSON.parse(text);
}

function normalize(json, sp) {
  const inc = json.included || [];
  const find = (type, id) => inc.find(x => x.type === type && String(x.id) === String(id));
  return (json.data || []).map(a => {
    const at = a.attributes || {};
    const rel = a.relationships || {};
    const picRef = rel.pictures?.data?.[0];
    const pic = picRef ? find('pictures', picRef.id)?.attributes : null;
    const orgRef = rel.orgs?.data?.[0];
    const org = orgRef ? find('orgs', orgRef.id)?.attributes || {} : {};
    // Size by weight when the rescue gives one: under 10, 10-49, 50-99, 100+ lbs.
    const w = parseFloat(at.sizeCurrent);
    const lbs = Number.isFinite(w) && w > 0 ? (/kilo|kg/i.test(at.sizeUOM || '') ? w * 2.2046 : w) : null;
    const size = lbs ? (lbs < 10 ? 'Small' : lbs < 50 ? 'Medium' : lbs < 100 ? 'Large' : 'X-Large')
      : /^x-?large$/i.test(at.sizeGroup || '') ? 'X-Large' : (at.sizeGroup || 'Medium');
    // Age by birth date when given: under 1, 1-3, 3-9, 10+ years.
    const bornH = hoursSince(at.birthDate);
    const mos = bornH == null ? null : bornH / 24 / 30.44;
    const age = mos == null ? at.ageGroup : mos < 12 ? 'Baby' : mos < 36 ? 'Young' : mos < 120 ? 'Adult' : 'Senior';
    const good = [];
    if (yes(at.isKidsOk)) good.push('Kids');
    if (yes(at.isDogsOk)) good.push('Dogs');
    if (yes(at.isCatsOk)) good.push('Cats');
    const updatedH = hoursSince(at.updatedDate);
    const availH = hoursSince(at.availableDate || at.createdDate);
    return {
      id: 'rg' + a.id,
      name: decode(at.name) || 'Unnamed',
      sp,
      breed: decode(at.breedString || at.breedPrimary) || (sp === 'dog' ? 'Mixed breed dog' : 'Domestic cat'),
      age: ['Baby', 'Young', 'Adult', 'Senior'].includes(age) ? age : 'Adult',
      ageT: decode(at.ageString) || at.ageGroup || 'Age unknown',
      sex: at.sex || 'Unknown',
      size: ['Small', 'Medium', 'Large', 'X-Large'].includes(size) ? size : 'Medium',
      lbs: lbs ? Math.round(lbs) : null,
      city: decode(org.citystate || [org.city, org.state].filter(Boolean).join(', ')) || 'Kentucky area',
      org: decode(org.name) || 'Rescue organization',
      orgUrl: org.url || null,
      lat: num(at.locationLat ?? org.lat ?? org.latitude),
      lon: num(at.locationLon ?? org.lon ?? org.lng ?? org.longitude),
      url: at.url || null,
      photo: pic?.large?.url || pic?.original?.url || at.pictureThumbnailUrl || null,
      good,
      src: ['feed'],
      fresh: updatedH ?? 48,
      days: availH == null ? null : Math.round(availH / 24),
      desc: decode(at.descriptionText).slice(0, 700),
    };
  });
}

const animals = [];
for (const [species, sp] of [['dogs', 'dog'], ['cats', 'cat']]) {
  let got = 0;
  for (let n = 1; got < PER_SPECIES; n++) {
    const json = await page(species, n);
    const rows = normalize(json, sp);
    animals.push(...rows);
    got += rows.length;
    const pages = json.meta?.pages ?? json.meta?.pageCount ?? n;
    if (!rows.length || n >= pages) break;
  }
  console.log(`${species}: ${got}`);
}

if (!animals.length) {
  console.log('No animals came back, so the existing data file is left as it is.');
  process.exit(0);
}

const seen = new Set();
const unique = animals.filter(a => !seen.has(a.id) && seen.add(a.id));
await mkdir('data', { recursive: true });
await writeFile('data/animals.json', JSON.stringify({
  updated: new Date().toISOString(),
  source: 'RescueGroups.org',
  postal: POSTAL,
  miles: MILES,
  count: unique.length,
  animals: unique,
}, null, 0) + '\n');
console.log(`Wrote ${unique.length} animals to data/animals.json`);
