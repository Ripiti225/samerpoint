// Salaires à payer, travailleur par travailleur : lectures / écritures Supabase.
// Logique dans lib/salairesTravailleurs.js ; base : supabase_salaires_par_travailleur.sql.
import { journaliser } from './journal'
import { supabase } from './supabase'

export const MESSAGE_MIGRATION_SALAIRES = 'Le détail par travailleur a besoin de supabase_salaires_par_travailleur.sql : il faut passer ce fichier dans Supabase.'

function migrationManquante(error) {
  return ['42P01', 'PGRST202', 'PGRST205', '42883'].includes(error?.code)
    || /salaires_du_lignes|salaires_paiements_lignes|tresorerie_payer_salaires|salaires_repartir_deja_paye|does not exist|Could not find/i.test(error?.message || '')
}

function echec(error, message) {
  if (!error) return
  if (migrationManquante(error)) throw new Error(MESSAGE_MIGRATION_SALAIRES)
  // Messages de la base déjà en français (montant trop élevé…) : on les garde.
  if (error.code === 'P0001' && error.message) throw new Error(error.message)
  throw new Error(message)
}

const contexte = (user, restaurantId) => ({ userId: user?.userId || null, userNom: user?.userNom || null, restaurantId: restaurantId || null })

/** Mois précédent ('2026-10-01' → '2026-09-01'). */
export function moisPrecedent(mois) {
  const [a, m] = String(mois).slice(0, 7).split('-').map(Number)
  const t = a * 12 + (m - 1) - 1
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}

/**
 * Détail d'un dû : lignes + répartition des versements.
 * @returns {Promise<{lignes: object[], allocations: object[], migration: boolean}>}
 */
export async function chargerDetailSalaires(duId) {
  const [l, a] = await Promise.all([
    supabase.from('salaires_du_lignes').select('*').eq('du_id', duId),
    supabase.from('salaires_paiements_lignes').select('*').eq('du_id', duId),
  ])
  if (l.error || a.error) {
    if (migrationManquante(l.error || a.error)) return { lignes: [], allocations: [], migration: true }
    throw new Error('Impossible de lire le détail des salaires.')
  }
  return { lignes: l.data || [], allocations: a.data || [], migration: false }
}

/** Travailleurs actifs du restaurant + détail du mois précédent (pour pré-remplir). */
export async function chargerPropositions(du) {
  // Sans restaurant : les salaires de l'administration (salariés sans restaurant).
  const qTravs = supabase.from('travailleurs').select('id, nom, poste, statut').neq('statut', 'archive')
  const qAvant = supabase.from('tresorerie_dus').select('id').eq('categorie', 'salaire').eq('mois', moisPrecedent(du.mois))
  const [travs, avant] = await Promise.all([
    (du.restaurant_id ? qTravs.eq('restaurant_id', du.restaurant_id) : qTravs.eq('administration', true)).range(0, 999),
    (du.restaurant_id ? qAvant.eq('restaurant_id', du.restaurant_id) : qAvant.is('restaurant_id', null)).maybeSingle(),
  ])
  if (travs.error) throw new Error('Impossible de lire l\'équipe du restaurant.')
  let precedentes = []
  if (avant.data?.id) {
    const { data } = await supabase.from('salaires_du_lignes').select('travailleur_id, montant').eq('du_id', avant.data.id)
    precedentes = data || []
  }
  return { travailleurs: travs.data || [], precedentes }
}

/**
 * Enregistre le détail saisi (lignes déjà validées par validerSaisie).
 * Les lignes existantes sont mises à jour, les nouvelles ajoutées, celles qui
 * disparaissent supprimées (jamais une ligne qui a déjà reçu un paiement).
 */
export async function enregistrerLignes({ du, lignes, existantes = [], payesParLigne = {} }, user) {
  const gardees = new Set(lignes.filter(l => l.id).map(l => l.id))
  const aSupprimer = existantes.filter(l => !gardees.has(l.id))
  const bloquee = aSupprimer.find(l => Number(payesParLigne[l.id] || 0) > 0)
  if (bloquee) throw new Error(`${bloquee.nom} a déjà reçu un paiement : il ne peut pas être retiré.`)

  if (aSupprimer.length) {
    const { error } = await supabase.from('salaires_du_lignes').delete().in('id', aSupprimer.map(l => l.id))
    echec(error, 'Le détail n\'a pas pu être enregistré.')
  }
  for (const l of lignes.filter(x => x.id)) {
    const { error } = await supabase.from('salaires_du_lignes').update({ nom: l.nom, poste: l.poste || null, montant: l.montant }).eq('id', l.id)
    echec(error, 'Le détail n\'a pas pu être enregistré.')
  }
  const nouvelles = lignes.filter(x => !x.id).map(l => ({
    du_id: du.id, travailleur_id: l.travailleur_id || null, nom: l.nom, poste: l.poste || null, montant: l.montant,
    source: 'saisie', cree_par_nom: user?.userNom || null,
  }))
  if (nouvelles.length) {
    const { error } = await supabase.from('salaires_du_lignes').insert(nouvelles)
    echec(error, 'Le détail n\'a pas pu être enregistré.')
  }
  journaliser('salaires_detail_enregistre', {
    du_id: du.id, mois: du.mois, travailleurs: lignes.length, total: lignes.reduce((s, l) => s + l.montant, 0),
  }, contexte(user, du.restaurant_id))
}

/** Aligne le dû sur le total du détail (+ la retenue sur litiges). */
export async function alignerDuSurDetail({ du, total }, user) {
  const nouveau = total + (Number(du.retenue_litiges) || 0)
  const { error } = await supabase.from('tresorerie_dus').update({ montant_du: nouveau }).eq('id', du.id)
  echec(error, 'Le montant des salaires n\'a pas pu être changé.')
  journaliser('tresorerie_du_modifie', { id: du.id, categorie: du.categorie, mois: du.mois, montant_avant: du.montant_du, montant_du: nouveau, raison: 'détail par travailleur' },
    contexte(user, du.restaurant_id))
}

/** Paie les travailleurs cochés : un versement Trésorerie + la part de chacun. */
export async function payerSalaires({ du, parts, source, compteId, date, libelle, photoUrl, note }, user) {
  const texteNote = (note || '').trim()
  const { error } = await supabase.rpc('tresorerie_payer_salaires', {
    p_du: du.id,
    p_lignes: parts,
    p_source: source,
    p_compte_id: source === 'compte' ? compteId : null,
    p_date: date,
    p_libelle: libelle || null,
    p_photo_url: photoUrl || null,
    p_user_id: user?.userId || null,
    p_user_nom: user?.userNom || null,
    p_note: texteNote || null,
  })
  echec(error, 'Le paiement n\'a pas pu être enregistré.')
  journaliser('salaires_paiement_travailleurs', {
    du_id: du.id, mois: du.mois, parts, total: parts.reduce((s, p) => s + p.montant, 0), source, compte_id: compteId || null, date,
  }, contexte(user, du.restaurant_id))
}

/** Dit à qui est allé un argent déjà versé avant le détail. */
export async function repartirDejaPaye({ du, parts }, user) {
  const { error } = await supabase.rpc('salaires_repartir_deja_paye', { p_du: du.id, p_lignes: parts, p_user_nom: user?.userNom || null })
  echec(error, 'La répartition n\'a pas pu être enregistrée.')
  journaliser('salaires_deja_paye_reparti', { du_id: du.id, mois: du.mois, parts }, contexte(user, du.restaurant_id))
}

/**
 * Validation d'un état de salaire : son détail devient celui du dû, sauf si le
 * dû a déjà un détail qui a reçu des paiements (on ne touche à rien).
 * Ne bloque jamais la validation : renvoie un avertissement au besoin.
 * @returns {Promise<string|null>}
 */
export async function ecrireDetailDepuisEtat({ duId, etatId, lignesEtat }) {
  try {
    const { lignes, allocations, migration } = await chargerDetailSalaires(duId)
    if (migration) return null
    if (allocations.length) return 'Le détail par travailleur de ces salaires a déjà des paiements : il n\'a pas été remplacé par l\'état.'
    if (lignes.length) {
      const { error } = await supabase.from('salaires_du_lignes').delete().eq('du_id', duId)
      if (error) return 'Le détail par travailleur n\'a pas pu être remplacé par l\'état.'
    }
    const nouvelles = (lignesEtat || []).filter(l => Number(l.reste_a_payer) > 0).map(l => ({
      du_id: duId, travailleur_id: l.travailleur_id || null, nom: l.nom, poste: l.poste || null,
      montant: Number(l.reste_a_payer), source: 'etat', etat_id: etatId,
    }))
    if (nouvelles.length) {
      const { error } = await supabase.from('salaires_du_lignes').insert(nouvelles)
      if (error) return 'Le détail par travailleur n\'a pas pu être écrit depuis l\'état.'
    }
    return null
  } catch {
    return 'Le détail par travailleur n\'a pas pu être écrit depuis l\'état.'
  }
}

/** Réouverture d'un état : retire le détail qu'il avait écrit (jamais payé, la réouverture l'exige). */
export async function retirerDetailEtat(etatId) {
  const { error } = await supabase.from('salaires_du_lignes').delete().eq('etat_id', etatId).eq('source', 'etat')
  if (error && !migrationManquante(error)) throw new Error('Le détail par travailleur de l\'état n\'a pas pu être retiré.')
}
