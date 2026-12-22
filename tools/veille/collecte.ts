// Veille en ligne : posts Bluesky et articles récents, sans connexion ni clé. Lecture seule, rien n'est publié.
// Les posts X ne sont pas lisibles sans compte : ils viennent de la veille faite sur l'ordinateur (tools/veille/envoyer.js).
const UA = { 'User-Agent': 'NewsReader/1.0' };
const get = (u: string) => fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) });

// [thème, recherche, langue]
const BSKY: [string, string, string][] = [
  ['demande', '"music recommendations"', 'en'], ['demande', '"need new music"', 'en'], ['demande', '"music recs"', 'en'], ['demande', '"recommend me" music', 'en'], ['demande', '"what should i listen to"', 'en'], ['demande', '"new music" suggestions', 'en'], ['demande', '"music suggestions"', 'en'],
  ['algo', '"spotify algorithm"', 'en'], ['algo', '"discover weekly"', 'en'], ['algo', '"same 20 songs"', 'en'], ['algo', '"smart shuffle"', 'en'], ['algo', 'spotify recommendations', 'en'], ['algo', '"spotify keeps"', 'en'], ['algo', 'spotify shuffle same songs', 'en'], ['algo', '"release radar"', 'en'],
  ['ia', '"AI music" spotify', 'en'], ['ia', '"AI slop" music streaming', 'en'],
  ['algo', 'algorithme spotify', 'fr'], ['algo', 'algorithme deezer', 'fr'],
];
// [thème, recherche Google Actualités, recherche Bing Actualités si Google refuse]
const NEWS: [string, string, string][] = [
  ['ia', 'q=%22AI+music%22+(Deezer+OR+Spotify+OR+streaming)+when:3d&hl=en-US&gl=US&ceid=US:en', 'q=%22AI+music%22+streaming+Spotify&setlang=en-US&cc=US'],
  ['algo', 'q=(Spotify+OR+Deezer)+(algorithm+OR+%22music+discovery%22)+when:3d&hl=en-US&gl=US&ceid=US:en', 'q=Spotify+music+discovery+algorithm&setlang=en-US&cc=US'],
  ['ia', 'q=musique+IA+(Deezer+OR+Spotify)+when:3d&hl=fr&gl=FR&ceid=FR:fr', 'q=musique+IA+Deezer&setlang=fr-FR&cc=FR'],
];
// Promotions, robots, sujets où une blague tomberait mal
const REJECT = /out now|pre-?save|my (new|latest|debut) (single|track|song|album|ep|playlist|video)|link in bio|check out my|new release|streaming everywhere|available (now|on)|giveaway|promo|follow (me|us|back)|onlyfans|nsfw|\b(1[0-7]) ?(yo|y\/o|years old)\b|suicid|self.?harm|depress|funeral|passed away|cancer|hospital|grie(f|v)|\bwar\b|gaza|israel|ukrain|trump|genocide|\bICE\b|weapon|drone|fuck you/i;
const ASK = /\?|recommend|recs|suggest|need|looking for|send me|drop/i;

export const alertes: string[] = []; // sources qui n'ont pas répondu, renvoyées par la fonction

type Item = { network: string; theme: string; url: string; author: string; body: string; posted_at: string; stats: Record<string, number> };

async function bluesky(): Promise<Item[]> {
  const since = new Date(Date.now() - 72 * 3600e3).toISOString();
  const lots = await Promise.all(BSKY.map(async ([theme, q, lang]) => {
    try {
      const r = await get(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&lang=${lang}&since=${since}&sort=top&limit=25`);
      if (!r.ok) { alertes.push(['bluesky', q, r.status].join(' ')); return []; }
      return ((await r.json()).posts || []).map((p: any) => ({ p, theme: theme === 'demande' && /algorithm/i.test(p.record?.text || '') ? 'algo' : theme }));
    } catch (e) { alertes.push(['bluesky', q, String(e)].join(' ')); return []; }
  }));
  const seen = new Set<string>(), out: (Item & { score: number })[] = [];
  for (const { p, theme } of lots.flat()) {
    const t: string = p.record?.text || '', a = p.author || {};
    if (seen.has(a.did) || p.record?.reply || t.length < 25 || t.length > 290 || REJECT.test(t)) continue;
    if (p.labels?.length || a.labels?.some((l: any) => l.val !== 'bsky-elder')) continue; // contenu signalé, ou compte qui refuse d'être montré hors connexion
    if (p.embed?.$type?.includes('external') || /https?:\/\/|\w\.(com|net|org|fm|co|io|be|ly)\b|#\w+.*#\w+.*#\w+/.test(t)) continue; // partage de lien ou pluie de mots-dièse
    if (/bot\b|promo/i.test(a.handle + ' ' + (a.displayName || ''))) continue;
    if (theme === 'demande' && !ASK.test(t)) continue;
    if (theme !== 'demande' && !/spotify|deezer|apple music|youtube music|tidal|shuffle|playlist|discover weekly|release radar/i.test(t)) continue;
    seen.add(a.did);
    const age = (Date.now() - Date.parse(p.record.createdAt)) / 3600e3;
    out.push({
      network: 'bluesky', theme, author: a.displayName || a.handle, body: t.slice(0, 400), posted_at: p.record.createdAt,
      url: `https://bsky.app/profile/${a.handle}/post/${p.uri.split('/').pop()}`,
      stats: { reponses: p.replyCount || 0, partages: p.repostCount || 0, jaime: p.likeCount || 0 },
      score: Math.log2(1 + (p.likeCount || 0) + 3 * (p.replyCount || 0)) - age / 12,
    });
  }
  const best = (th: string, n: number) => out.filter(o => o.theme === th).sort((x, y) => y.score - x.score).slice(0, n);
  return [...best('demande', 4), ...best('algo', 4), ...best('ia', 2)].map(({ score: _, ...i }) => i);
}

const txt = (x: string, tag: string) => (x.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '')
  .replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();

// Google Actualités refuse certains serveurs : Bing prend alors le relais.
async function feed(google: string, bing: string): Promise<string> {
  try {
    const r = await get('https://news.google.com/rss/search?' + google), xml = await r.text();
    if (xml.includes('<item>')) return xml;
    alertes.push('google ' + r.status);
  } catch (e) { alertes.push('google ' + String(e)); }
  const r = await get('https://www.bing.com/news/search?' + bing + '&format=rss');
  if (!r.ok) alertes.push('bing ' + r.status);
  return r.text();
}
// Bing passe par une adresse de redirection : on garde celle de l'article
const direct = (u: string) => { try { return (new URL(u).searchParams.get('url') || u).replace(/^http:/, 'https:'); } catch { return u; } };

async function news(): Promise<Item[]> {
  const out: Item[] = [], seen: Set<string>[] = [];
  for (const [theme, google, bing] of NEWS) {
    try {
      const xml = await feed(google, bing);
      let n = 0;
      for (const [, it] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const source = txt(it, 'source') || txt(it, 'News:Source'), title = txt(it, 'title').replace(' - ' + source, ''), date = Date.parse(txt(it, 'pubDate'));
        if (!(Date.now() - date < 72 * 3600e3)) continue;
        if (!/spotify|deezer|apple music|streaming|tidal|qobuz|youtube music|music|musique/i.test(title) || /stock|shares|share price|nyse|investor|bourse|\baction\b/i.test(title)) continue;
        const w = new Set(title.toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []);
        if (seen.some(s => [...w].filter(x => s.has(x)).length >= Math.min(4, w.size * .6))) continue; // même histoire, autre journal
        seen.push(w);
        out.push({ network: 'actu', theme, url: direct(txt(it, 'link')), author: source, body: title, posted_at: new Date(date).toISOString(), stats: {} });
        if (++n === 1) break; // un article par recherche et par passage
      }
    } catch (e) { alertes.push(['actu', String(e)].join(' ')); }
  }
  return out;
}

export const collecte = async () => { alertes.length = 0; return (await Promise.all([bluesky(), news()])).flat(); };
