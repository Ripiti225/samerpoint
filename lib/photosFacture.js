// Plusieurs photos par facture fournisseur (Déductions gérant).
//
// Côté saisie (brouillon `draft_gerant.fournisseurs[id]`) : `photos` porte la
// liste complète, `photoUri` garde la première pour tous les contrôles et
// écrans qui n'en lisent qu'une (photo obligatoire, brouillons, anciens
// brouillons sans `photos`).
// Côté base (`transactions_fournisseurs`, `historique_credit_fournisseurs`) :
// `photos_urls` (text[]) porte la liste, `photo_url` la première
// (supabase_photos_factures_multiples.sql).

export const MAX_PHOTOS_FACTURE = 5

const estTexte = v => typeof v === 'string' && v.length > 0

function dedoublonner(liste) {
  return [...new Set(liste.filter(estTexte))]
}

/**
 * Photos d'une saisie du brouillon gérant, dans l'ordre d'ajout.
 * @param {{ photos?: string[], photoUri?: string|null }|null|undefined} saisie
 * @returns {string[]}
 */
export function photosDeSaisie(saisie) {
  const liste = Array.isArray(saisie?.photos) ? saisie.photos : []
  return dedoublonner(liste.length > 0 ? liste : [saisie?.photoUri])
}

/**
 * Photos d'une ligne en base (ou d'un objet mixte : ligne reconstruite depuis
 * un brouillon). La liste prime, la colonne simple sert de repli.
 * @param {{ photos_urls?: string[]|null, photo_url?: string|null, photos?: string[], photoUri?: string|null }|null|undefined} ligne
 * @returns {string[]}
 */
export function photosDeLigne(ligne) {
  if (Array.isArray(ligne?.photos_urls) && ligne.photos_urls.some(estTexte)) {
    return dedoublonner(ligne.photos_urls)
  }
  if (estTexte(ligne?.photo_url)) return [ligne.photo_url]
  return photosDeSaisie(ligne)
}

/**
 * Champs à fusionner dans la saisie après l'ajout d'une photo.
 * Au-delà de MAX_PHOTOS_FACTURE, la saisie reste inchangée.
 * @returns {{ photos: string[], photoUri: string|null }}
 */
export function ajouterPhotoSaisie(saisie, url) {
  const actuelles = photosDeSaisie(saisie)
  const photos = !estTexte(url) || actuelles.length >= MAX_PHOTOS_FACTURE
    ? actuelles
    : dedoublonner([...actuelles, url])
  return { photos, photoUri: photos[0] || null }
}

/**
 * Champs à fusionner dans la saisie après le retrait de la photo n° index.
 * @returns {{ photos: string[], photoUri: string|null }}
 */
export function retirerPhotoSaisie(saisie, index) {
  const photos = photosDeSaisie(saisie).filter((_, i) => i !== index)
  return { photos, photoUri: photos[0] || null }
}

/**
 * Colonnes photo à écrire en base pour une saisie.
 * @returns {{ photo_url: string|null, photos_urls: string[]|null }}
 */
export function colonnesPhotos(saisie) {
  const photos = photosDeSaisie(saisie)
  return { photo_url: photos[0] || null, photos_urls: photos.length > 0 ? photos : null }
}
