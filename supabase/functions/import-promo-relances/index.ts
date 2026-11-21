// =====================================================================
//  Supabase Edge Function : import-promo-relances
//
//  Copie dans `promo_relances` de Samtrackly les codes promo « cartes colis »
//  que des clients ont gardés sur leur numéro, avec consentement, et pas encore
//  utilisés — pour l'onglet « Promo −20 % » de l'écran Contacts (relance
//  manuelle, brief PROMO § 7 bis). Voir supabase_promo_relances.sql.
//
//  Lit le cloud POS côté serveur avec la clé de service (secrets POS_URL,
//  POS_CLE_SERVICE, déjà utilisés par import-contacts-pos) : jamais par une
//  fonction publique, on transporte des numéros. Le code n'arrive ici que
//  masqué. Chaque passage refait la liste entière : les codes utilisés,
//  expirés ou annulés depuis le précédent en sortent.
//
//  Appelée chaque heure par pg_cron (`import-promo-relances`).
//  Déploiement : npx supabase functions deploy import-promo-relances --project-ref wlwotzxnzowbkbfcpnyi
// =====================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { versRelance } from '../../../lib/promoRelances.js'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const pos = createClient(Deno.env.get('POS_URL')!, Deno.env.get('POS_CLE_SERVICE')!, { auth: { persistSession: false } })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Supabase coupe à 1 000 lignes : lecture par pages. */
async function toutLire(lire: (de: number, a: number) => PromiseLike<{ data: any[] | null; error: unknown }>) {
  const lignes: any[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await lire(de, de + 999)
    if (error) throw error
    lignes.push(...(data ?? []))
    if (!data || data.length < 1000) return lignes
  }
}

Deno.serve(async () => {
  try {
    const debut = new Date()

    const { data: restos, error: eR } = await pos.from('restaurants').select('restaurant_id, samtrackly_id')
    if (eR) throw eR
    const correspondance = Object.fromEntries((restos ?? []).filter(r => r.samtrackly_id).map(r => [r.restaurant_id, r.samtrackly_id]))

    const lotsLus = await toutLire((de, a) =>
      pos.from('promo_lots').select('restaurant_id, id, valide_au, pourcentage, annule_le').order('id').range(de, a))
    const lots = Object.fromEntries(lotsLus.map(l => [`${l.restaurant_id}:${l.id}`, l]))

    const codes = await toutLire((de, a) =>
      pos.from('promo_codes')
        .select('id, restaurant_id, lot_id, code, statut, telephone, active_le, consentement_relance')
        .not('telephone', 'is', null)
        .eq('consentement_relance', true)
        .in('statut', ['DISPONIBLE', 'RESERVE'])
        .order('id').range(de, a))

    const vuLe = debut.toISOString()
    const lignes = codes.map(c => versRelance(c, lots, correspondance, debut)).filter(Boolean).map(l => ({ ...l, vu_le: vuLe }))
    for (let i = 0; i < lignes.length; i += 500) {
      const { error } = await admin.from('promo_relances').upsert(lignes.slice(i, i + 500), { onConflict: 'pos_code_id' })
      if (error) throw error
    }

    // Seulement après un import complet : ce qui n'a pas été revu ne se relance plus.
    const { error: eD, count } = await admin.from('promo_relances').delete({ count: 'exact' }).lt('vu_le', vuLe)
    if (eD) throw eD

    return json({ ok: true, lus: codes.length, a_relancer: lignes.length, retires: count ?? 0 })
  } catch (e) {
    console.error('import-promo-relances', e)
    return json({ ok: false, erreur: String((e as Error)?.message ?? e) }, 500)
  }
})
