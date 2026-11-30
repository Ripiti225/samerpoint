// Espace Administration : lectures / écritures Supabase (supabase_administration.sql).
// Logique dans lib/administration.js.
import * as DocumentPicker from 'expo-document-picker'

import { journaliser } from './journal'
import { supabase } from './supabase'

export const MESSAGE_MIGRATION_ADMIN = 'L\'espace Administration a besoin de supabase_administration.sql : il faut passer ce fichier dans Supabase.'

function migrationManquante(error) {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code)
    || /admin_elements|admin_contacts|admin_echeances|does not exist|Could not find/i.test(error?.message || '')
}

function echec(error, message) {
  if (!error) return
  throw new Error(migrationManquante(error) ? MESSAGE_MIGRATION_ADMIN : message)
}

const contexte = user => ({ userId: user?.userId || null, userNom: user?.userNom || null })

/**
 * Tout l'espace en une fois (volumes faibles : quelques centaines de lignes).
 * @returns {Promise<{elements, contacts, echeances, faites, societes, restaurants, migration: boolean}>}
 */
export async function chargerAdministration() {
  const [elements, contacts, echeances, faites, societes, restaurants] = await Promise.all([
    supabase.from('admin_elements').select('*').order('titre').range(0, 1999),
    supabase.from('admin_contacts').select('*').order('organisme').range(0, 1999),
    supabase.from('admin_echeances').select('*').order('titre'),
    supabase.from('admin_echeances_faites').select('*').order('fait_le', { ascending: false }).range(0, 4999),
    supabase.from('employeurs_paie').select('*'),
    supabase.from('restaurants').select('id, nom'),
  ])
  const premiere = [elements, contacts, echeances, faites, societes].find(r => r.error)?.error
  if (premiere) {
    if (migrationManquante(premiere)) {
      return { elements: [], contacts: [], echeances: [], faites: [], societes: societes.data || [], restaurants: restaurants.data || [], migration: true }
    }
    throw new Error('Impossible de lire l\'espace Administration.')
  }
  return {
    elements: elements.data || [], contacts: contacts.data || [], echeances: echeances.data || [], faites: faites.data || [],
    societes: societes.data || [], restaurants: restaurants.data || [], migration: false,
  }
}

// ── Sociétés ─────────────────────────────────────────────────────────────────

export async function enregistrerSociete(marque, champs, user) {
  const { error } = await supabase.from('employeurs_paie').upsert({ marque, ...champs, updated_at: new Date().toISOString() }, { onConflict: 'marque' })
  echec(error, 'L\'identité de la société n\'a pas pu être enregistrée.')
  journaliser('admin_societe_modifiee', { marque, champs: Object.keys(champs) }, contexte(user))
}

// ── Dossiers ─────────────────────────────────────────────────────────────────

export async function enregistrerElement(ligne, id, user) {
  const horodatage = new Date().toISOString()
  const { error } = id
    ? await supabase.from('admin_elements').update({ ...ligne, modifie_par_nom: user?.userNom || null, updated_at: horodatage }).eq('id', id)
    : await supabase.from('admin_elements').insert({ ...ligne, cree_par_nom: user?.userNom || null })
  echec(error, 'Le dossier n\'a pas pu être enregistré.')
  journaliser(id ? 'admin_dossier_modifie' : 'admin_dossier_ajoute', { id: id || null, type: ligne.type, titre: ligne.titre }, contexte(user))
}

export async function supprimerElement(element, user) {
  const { error } = await supabase.from('admin_elements').delete().eq('id', element.id)
  echec(error, 'Le dossier n\'a pas pu être supprimé.')
  journaliser('admin_dossier_supprime', { id: element.id, type: element.type, titre: element.titre }, contexte(user))
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export async function enregistrerContact(ligne, id, user) {
  const { error } = id
    ? await supabase.from('admin_contacts').update(ligne).eq('id', id)
    : await supabase.from('admin_contacts').insert({ ...ligne, cree_par_nom: user?.userNom || null })
  echec(error, 'Le contact n\'a pas pu être enregistré.')
  journaliser(id ? 'admin_contact_modifie' : 'admin_contact_ajoute', { organisme: ligne.organisme, nom: ligne.nom || null }, contexte(user))
}

export async function supprimerContact(contact, user) {
  const { error } = await supabase.from('admin_contacts').delete().eq('id', contact.id)
  echec(error, 'Le contact n\'a pas pu être supprimé.')
  journaliser('admin_contact_supprime', { organisme: contact.organisme, nom: contact.nom || null }, contexte(user))
}

// ── Déclarations ─────────────────────────────────────────────────────────────

export async function enregistrerEcheance(ligne, id, user) {
  const { error } = id
    ? await supabase.from('admin_echeances').update(ligne).eq('id', id)
    : await supabase.from('admin_echeances').insert(ligne)
  echec(error, 'La déclaration n\'a pas pu être enregistrée.')
  journaliser(id ? 'admin_echeance_modifiee' : 'admin_echeance_ajoutee', { titre: ligne.titre, jour: ligne.jour, mois: ligne.mois ?? null }, contexte(user))
}

export async function supprimerEcheance(echeance, user) {
  const { error } = await supabase.from('admin_echeances').delete().eq('id', echeance.id)
  echec(error, 'La déclaration n\'a pas pu être supprimée.')
  journaliser('admin_echeance_supprimee', { titre: echeance.titre }, contexte(user))
}

/** Coche une déclaration faite pour une société et une période. */
export async function marquerFaite({ echeance, periode, marque, note, fichiers = [] }, user) {
  const { error } = await supabase.from('admin_echeances_faites').upsert({
    echeance_id: echeance.id, periode, marque, note: note || null, fichiers, fait_par_nom: user?.userNom || null,
    fait_le: new Date().toISOString().slice(0, 10),
  }, { onConflict: 'echeance_id,periode,marque' })
  echec(error, 'La déclaration n\'a pas pu être notée comme faite.')
  journaliser('admin_declaration_faite', { titre: echeance.titre, periode, marque }, contexte(user))
}

export async function annulerFaite(faite, echeance, user) {
  const { error } = await supabase.from('admin_echeances_faites').delete().eq('id', faite.id)
  echec(error, 'La déclaration n\'a pas pu être remise à faire.')
  journaliser('admin_declaration_annulee', { titre: echeance?.titre || null, periode: faite.periode, marque: faite.marque }, contexte(user))
}

// ── Fichiers ─────────────────────────────────────────────────────────────────

/**
 * Choisit un PDF et l'envoie dans le bucket documents-pdf (comme l'écran
 * Documents). @returns {Promise<{url, type: 'pdf', nom}|null>} null si annulé.
 */
export async function envoyerPdf() {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true })
  if (result.canceled || !result.assets?.[0]) return null
  const asset = result.assets[0]
  const nom = asset.name || 'document.pdf'
  const path = `administration/${Date.now()}_${nom.replace(/[^\w.-]+/g, '_')}`
  const blob = await (await fetch(asset.uri)).blob()
  const { error } = await supabase.storage.from('documents-pdf').upload(path, blob, { contentType: 'application/pdf', upsert: true })
  if (error) throw new Error(`L'envoi du PDF a échoué : ${error.message}`)
  const { data } = supabase.storage.from('documents-pdf').getPublicUrl(path)
  return { url: data.publicUrl, type: 'pdf', nom }
}

// ── Salariés de l'administration (supabase_salaries_administration.sql) ─────

/** @returns {Promise<{salaries: object[], migration: boolean}>} */
export async function chargerSalariesAdministration() {
  const { data, error } = await supabase.from('travailleurs')
    .select('id, nom, poste, type_contrat, contact, date_embauche, employeur_marque, salaire_mensuel, statut')
    .eq('administration', true).neq('statut', 'archive').order('nom')
  if (error) {
    if (migrationManquante(error) || /administration|employeur_marque|salaire_mensuel/i.test(error.message || '')) return { salaries: [], migration: true }
    throw new Error('Impossible de lire les salariés de l\'administration.')
  }
  return { salaries: data || [], migration: false }
}

/** Crée ou modifie un salarié de l'administration (travailleur sans restaurant). */
export async function enregistrerSalarie(ligne, id, user) {
  const { error } = id
    ? await supabase.from('travailleurs').update({
      poste: ligne.poste, type_contrat: ligne.type_contrat, contact: ligne.contact, date_embauche: ligne.date_embauche,
      employeur_marque: ligne.employeur_marque, salaire_mensuel: ligne.salaire_mensuel,
    }).eq('id', id)
    : await supabase.from('travailleurs').insert({
      ...ligne, restaurant_id: null, administration: true, actif: true, statut: 'actif',
    })
  echec(error, 'Le salarié n\'a pas pu être enregistré.')
  journaliser(id ? 'admin_salarie_modifie' : 'admin_salarie_ajoute', {
    travailleur_id: id || null, nom: ligne.nom, poste: ligne.poste, employeur: ligne.employeur_marque, salaire_mensuel: ligne.salaire_mensuel,
  }, contexte(user))
}
