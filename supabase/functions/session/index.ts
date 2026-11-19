// =====================================================================
//  Supabase Edge Function : session
//
//  Ouvre une SESSION SERVEUR à la connexion par code (sécurité, étape 1).
//
//  Avant : le serveur vérifiait le code (connexion_utilisateur), puis
//  l'application gardait l'identifiant de la personne pour elle et appelait
//  toute la base avec la clé publique. La base ne savait jamais qui appelait,
//  donc ne pouvait rien refuser à quiconque avait extrait cette clé.
//
//  Maintenant : même vérification (mêmes erreurs, même blocage après 5 codes
//  faux), puis, si le code est juste, un jeton Supabase Auth au nom du compte.
//  L'application l'envoie avec chaque appel (lib/sessionServeur.js) ; l'étape 2
//  pourra alors fermer les tables à la clé publique.
//
//  Chaque compte de `utilisateurs` a un compte Supabase Auth invisible, de
//  même id, créé à sa première connexion : pas d'e-mail réel, pas de mot de
//  passe. La session est ouverte par un lien de connexion généré ET consommé
//  ici même — il ne quitte jamais le serveur. Rôle et restaurant voyagent dans
//  `app_metadata`, que seul le serveur peut écrire.
//
//  Corps : { user_id, pin } → la réponse de connexion_utilisateur, plus
//  `session: { access_token, refresh_token, expires_at }` si le code est juste.
//  Si la session ne peut pas s'ouvrir, la connexion réussit quand même
//  (session: null) : l'étape 1 ne doit empêcher personne d'entrer.
//
//  Secrets : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY (fournis).
//  Déploiement : npx supabase functions deploy session --project-ref wlwotzxnzowbkbfcpnyi --no-verify-jwt
//  (le jeton de la passerelle est inutile : la preuve, c'est le code.)
// =====================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const URL_PROJET = Deno.env.get('SUPABASE_URL')!
const sansStockage = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL_PROJET, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sansStockage)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INDISPONIBLE = { statut: 'erreur', message: 'Le serveur ne répond pas. Réessayez.' }

type Compte = { id: string; role: string; restaurant_id: string | null }

/** Adresse technique du compte Auth : `.invalid` est réservé, rien n'y part. */
const adresse = (id: string) => `${id}@comptes.samtrackly.invalid`

/** Crée le compte Auth à la première connexion, ou recale son rôle et son restaurant. */
async function preparerCompteAuth(u: Compte): Promise<void> {
  const app_metadata = { utilisateur_id: u.id, role: u.role, restaurant_id: u.restaurant_id }
  const { data, error } = await admin.auth.admin.getUserById(u.id)
  if (error || !data?.user) {
    const { error: e2 } = await admin.auth.admin.createUser({ id: u.id, email: adresse(u.id), email_confirm: true, app_metadata })
    if (e2) throw new Error(`création du compte Auth : ${e2.message}`)
    return
  }
  const actuel = data.user.app_metadata ?? {}
  if (actuel.role !== u.role || actuel.restaurant_id !== u.restaurant_id || actuel.utilisateur_id !== u.id) {
    const { error: e3 } = await admin.auth.admin.updateUserById(u.id, { app_metadata })
    if (e3) throw new Error(`mise à jour du compte Auth : ${e3.message}`)
  }
}

/** Ouvre une session : lien de connexion généré puis consommé ici, jamais envoyé. */
async function ouvrirSession(u: Compte) {
  await preparerCompteAuth(u)
  const { data: lien, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: adresse(u.id) })
  if (error || !lien?.properties?.hashed_token) throw new Error(`lien de connexion : ${error?.message ?? 'vide'}`)

  // Client neuf à chaque fois : la session ne doit pas rester en mémoire de la fonction.
  const visiteur = createClient(URL_PROJET, Deno.env.get('SUPABASE_ANON_KEY')!, sansStockage)
  const { data, error: e2 } = await visiteur.auth.verifyOtp({ type: 'email', token_hash: lien.properties.hashed_token })
  if (e2 || !data?.session) throw new Error(`ouverture de session : ${e2?.message ?? 'vide'}`)
  const { access_token, refresh_token, expires_at } = data.session
  return { access_token, refresh_token, expires_at }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ statut: 'erreur', message: 'Méthode non autorisée' }, 405)

  const corps = await req.json().catch(() => null)
  const userId = corps?.user_id
  const pin = corps?.pin
  if (typeof userId !== 'string' || !UUID.test(userId) || typeof pin !== 'string' || pin.length > 12) {
    return json({ statut: 'erreur', message: 'Demande de connexion invalide.' }, 400)
  }

  // La vérification reste celle de la base : mêmes compteurs d'erreurs, même blocage.
  const { data: r, error } = await admin.rpc('connexion_utilisateur', { p_user: userId, p_pin: pin })
  if (error || !r) {
    console.error('session: connexion_utilisateur', error)
    return json(INDISPONIBLE, 503)
  }
  if (r.statut !== 'ok') return json(r)

  try {
    const { data: u, error: e2 } = await admin.from('utilisateurs').select('id, role, restaurant_id').eq('id', userId).single()
    if (e2 || !u) throw new Error(`lecture du compte : ${e2?.message ?? 'introuvable'}`)
    return json({ ...r, session: await ouvrirSession(u as Compte) })
  } catch (e) {
    console.error('session:', (e as Error).message)
    return json({ ...r, session: null })
  }
})
