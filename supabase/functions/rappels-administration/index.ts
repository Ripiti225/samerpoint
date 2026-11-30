// =====================================================================
//  Supabase Edge Function : rappels-administration
//
//  Appelée par pg_cron chaque jour à 8 h (Abidjan = UTC). Prévient le manager
//  (espace Administration, manager seul) : documents, contrats, véhicules…
//  qui expirent à J-30, J-7 et le jour même ; déclarations (CNPS, ITS, DISA…)
//  pas encore faites à J-7 et le jour même. Android (Expo), iPhone
//  (send-web-push) et notification dans l'app. Un même rappel ne part qu'une
//  fois (clé dans admin_rappels_envoyes).
//
//  Corps : { "essai": true?, "date": "AAAA-MM-JJ"? }
//  « essai » calcule et renvoie les messages SANS rien envoyer ni noter ;
//  « date » (essai seulement) simule un autre jour.
//
//  Déploiement : lib/administration.js part avec la fonction.
//    npx supabase functions deploy rappels-administration --project-ref wlwotzxnzowbkbfcpnyi
//  Puis : supabase_rappels_administration_cron.sql
// =====================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { messageRappels, rappelsANotifier } from '../../../lib/administration.js'

const URL_SUPABASE = Deno.env.get('SUPABASE_URL')!
const CLE_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(URL_SUPABASE, CLE_SERVICE, { auth: { persistSession: false } })
const ECRAN = 'administration'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function toutes(table: string, colonnes = '*', filtre?: (q: any) => any, ordre = 'id') {
  const lignes: any[] = []
  for (let debut = 0; ; debut += 1000) {
    let q = admin.from(table).select(colonnes).order(ordre).range(debut, debut + 999)
    if (filtre) q = filtre(q)
    const { data, error } = await q
    if (error) throw error
    lignes.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return lignes
}

async function envoyerExpo(tokens: string[], titre: string, corps: string) {
  if (!tokens.length) return 0
  const r = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(tokens.map(to => ({
      to, title: titre, body: corps, sound: 'default', channelId: 'default', data: { screen: ECRAN },
    }))),
  })
  const res = await r.json().catch(() => ({}))
  return (Array.isArray(res?.data) ? res.data : []).filter((x: any) => x?.status === 'ok').length
}

async function envoyerWeb(userId: string, titre: string, corps: string) {
  await fetch(`${URL_SUPABASE}/functions/v1/send-web-push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CLE_SERVICE}` },
    body: JSON.stringify({ type: 'rappel_administration', titre, message: corps, cible_user_id: userId, screen: ECRAN }),
  }).catch(() => {})
}

Deno.serve(async (req) => {
  try {
    const corpsRequete = await req.json().catch(() => ({}))
    const essai = corpsRequete.essai === true
    const dateEssai = essai && /^\d{4}-\d{2}-\d{2}$/.test(corpsRequete.date || '') ? corpsRequete.date : null
    const aujourdhui = dateEssai || new Date().toISOString().slice(0, 10)

    const [elements, echeances, faites] = await Promise.all([
      toutes('admin_elements', 'id, type, titre, marque, organisme, statut, date_expiration, details'),
      toutes('admin_echeances'),
      toutes('admin_echeances_faites', 'id, echeance_id, periode, marque'),
    ])
    const items = rappelsANotifier({ elements, echeances, faites, aujourdhui })
    if (!items.length) return json({ ok: true, aujourdhui, essai, rappels: 0 })
    if (essai) return json({ ok: true, aujourdhui, essai, rappels: items.length, message: messageRappels(items), items: items.map(i => i.cleEnvoi) })

    // Réserver chaque clé d'abord : un second appel le même jour n'envoie rien de plus.
    const gardes: any[] = []
    for (const item of items) {
      const { error } = await admin.from('admin_rappels_envoyes').insert({ cle: item.cleEnvoi, message: item.titre })
      if (!error) gardes.push(item)
      else if (error.code !== '23505') throw error
    }
    const msg = messageRappels(gardes)
    if (!msg) return json({ ok: true, aujourdhui, rappels: items.length, statut: 'déjà envoyé' })

    const [utilisateurs, tokens] = await Promise.all([
      toutes('utilisateurs', 'id, nom, role, actif', q => q.in('role', ['manager', 'directeur']).eq('actif', true)),
      toutes('admin_push_tokens', 'id, user_id, token'),
    ])
    const rapport: any[] = []
    for (const u of utilisateurs) {
      try {
        const android = await envoyerExpo(tokens.filter((t: any) => t.user_id === u.id).map((t: any) => t.token), msg.titre, msg.corps)
        await envoyerWeb(u.id, msg.titre, msg.corps)
        const { error } = await admin.from('notifications').insert({
          type: 'rappel_administration', titre: msg.titre, message: msg.corps, cible_user_id: u.id,
          cible_role: [], lu_par: [], screen: ECRAN,
        })
        rapport.push({ compte: u.nom, android, statut: error ? 'erreur' : 'envoyé', erreur: error?.message })
      } catch (e) {
        rapport.push({ compte: u.nom, statut: 'erreur', erreur: String((e as Error)?.message || e) })
      }
    }
    return json({ ok: true, aujourdhui, rappels: gardes.length, message: msg, envois: rapport })
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500)
  }
})
