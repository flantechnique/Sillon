// Fonction Supabase « sillon-veille », lancée par pg_cron deux fois par jour (voir README, section Veille).
import { alertes, collecte } from './collecte.ts';

const ingest = (token: string, items: unknown[]) => fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/sillon_watch_ingest', {
  method: 'POST', headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_token: token, p_items: items }),
});

Deno.serve(async (req: Request) => {
  const token = req.headers.get('x-cron-secret') || '';
  if (!token || !(await ingest(token, [])).ok) return new Response('accès refusé', { status: 403 }); // jeton vérifié avant toute collecte
  const items = await collecte();
  const r = await ingest(token, items);
  return Response.json({ trouves: items.length, alertes, nouveaux: r.ok ? await r.json() : null, erreur: r.ok ? undefined : await r.text() }, { status: r.ok ? 200 : 500 });
});
