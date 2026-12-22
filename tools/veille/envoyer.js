// Envoie la sélection X faite sur l'ordinateur vers la page privée veille.html.
// Usage : node tools/veille/envoyer.js selection.json
// selection.json : [{ network: 'x'|'actu', theme: 'demande'|'algo'|'ia'|'autre', mode: 'reply'|'quote', url, author, body, reply, posted_at, stats: { reponses, partages, jaime } }]
// La clé est lue dans ../sillon-admin.txt (hors du dépôt), jamais affichée.
const fs = require('fs'), path = require('path');
(async () => {
  const items = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  const key = fs.readFileSync(path.join(__dirname, '../../../sillon-admin.txt'), 'utf8').match(/k=([\w-]+)/)?.[1];
  if (!key) throw new Error('clé introuvable dans sillon-admin.txt');
  const r = await fetch('https://nqigjixiqtaavfscqhag.supabase.co/rest/v1/rpc/sillon_watch_add', {
    method: 'POST', headers: { apikey: 'sb_publishable_il0mHmr3JCISQaX-QeevDg_tKOmG3E4', 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: key, p_items: items }),
  });
  const out = await r.text();
  if (!r.ok) throw new Error(r.status + ' ' + out);
  console.log(`${out} ajoutés sur ${items.length} (les autres étaient déjà connus)`);
})().catch(e => { console.error('Envoi raté :', e.message); process.exit(1); });
