// ──────────────────────────────────────────────────────────────────────────────
// Espace Administration (manager seul). Logique pure : types de dossiers,
// expirations, calendrier des déclarations, rappels (écran, calendrier,
// notifications de la fonction rappels-administration).
// Conception : docs/superpowers/specs/2026-11-29-administration-design.md
// Tests : lib/administration.test.mjs
// ──────────────────────────────────────────────────────────────────────────────

/** Seul le manager (le patron) voit l'Administration ; directeur = même accès. */
export const peutVoirAdministration = role => role === 'manager' || role === 'directeur'

export const SOCIETES = [
  { marque: 'samer', nom: 'Chez Samer' },
  { marque: 'alkayan', nom: 'Al Kayan' },
  { marque: 'alabraise', nom: 'À la Braise' },
]
export const nomSociete = marque => SOCIETES.find(s => s.marque === marque)?.nom || 'Groupe'

// Champs de l'identité d'une société (table employeurs_paie).
export const CHAMPS_SOCIETE = [
  { cle: 'raison_sociale', label: 'Raison sociale' },
  { cle: 'forme_juridique', label: 'Forme juridique (SARL, SA…)' },
  { cle: 'rccm', label: 'RCCM (registre du commerce)' },
  { cle: 'numero_contribuable', label: 'Compte contribuable (NCC)' },
  { cle: 'numero_cnps', label: 'N° employeur CNPS' },
  { cle: 'regime_fiscal', label: 'Régime fiscal' },
  { cle: 'centre_impots', label: 'Centre des impôts' },
  { cle: 'activite', label: 'Activité' },
  { cle: 'capital', label: 'Capital (F)', montant: true },
  { cle: 'date_creation', label: 'Date de création', date: true },
  { cle: 'responsable', label: 'Gérant légal / responsable' },
  { cle: 'adresse', label: 'Adresse' },
  { cle: 'ville', label: 'Ville' },
  { cle: 'telephone', label: 'Téléphone' },
  { cle: 'email', label: 'E-mail' },
  { cle: 'banque', label: 'Banque' },
  { cle: 'rib', label: 'RIB' },
  { cle: 'note_admin', label: 'Note', multiline: true },
]

/**
 * Types de dossiers. `dates` : les dates surveillées (rappels, calendrier) —
 * colonne ou chemin dans `details`.
 */
export const TYPES = {
  document: {
    onglet: 'Documents', icone: 'file-certificate-outline', couleur: '#2F6FD8', nouveau: 'Nouveau document',
    aide: 'RCCM, DFE, attestations CNPS et fiscale, autorisation d\'exploitation, hygiène, assurances…',
    labels: { titre: 'Document', organisme: 'Délivré par', numero: 'Numéro', date_debut: 'Délivré le', date_expiration: 'Expire le' },
    champs: ['organisme', 'numero', 'date_debut', 'date_expiration'],
    dates: [{ champ: 'date_expiration', libelle: 'expire' }],
  },
  contrat: {
    onglet: 'Contrats', icone: 'file-sign', couleur: '#0E9F6E', nouveau: 'Nouveau contrat ou abonnement',
    aide: 'CIE, SODECI, internet, gaz, sécurité, dératisation, logiciels, bail…',
    labels: { titre: 'Contrat / abonnement', organisme: 'Prestataire', numero: 'N° de contrat ou client', date_debut: 'Début', date_expiration: 'Échéance / renouvellement', montant: 'Montant (F)' },
    champs: ['organisme', 'numero', 'montant', 'periodicite', 'date_debut', 'date_expiration'],
    dates: [{ champ: 'date_expiration', libelle: 'à renouveler' }],
  },
  partenaire: {
    onglet: 'Partenaires', icone: 'handshake-outline', couleur: '#D53F8C', nouveau: 'Nouveau contrat partenaire',
    aide: 'Glovo, Yango, banques, fournisseurs principaux…',
    labels: { titre: 'Contrat', organisme: 'Partenaire', numero: 'Référence', date_debut: 'Signé le', date_expiration: 'Fin / renouvellement', commission: 'Commission (%)' },
    champs: ['organisme', 'numero', 'details.commission', 'date_debut', 'date_expiration'],
    dates: [{ champ: 'date_expiration', libelle: 'à renouveler' }],
  },
  vehicule: {
    onglet: 'Véhicules', icone: 'moped', couleur: '#B7791F', nouveau: 'Nouveau véhicule',
    aide: 'Motos de livraison et voitures : assurance, visite technique, vignette, carte grise.',
    labels: { titre: 'Véhicule (ex. Moto livraison 1)', immatriculation: 'Immatriculation', genre: 'Moto ou voiture', assurance: 'Assurance jusqu\'au', visite: 'Visite technique jusqu\'au', vignette: 'Vignette jusqu\'au' },
    champs: ['details.immatriculation', 'details.genre', 'details.assurance', 'details.visite', 'details.vignette'],
    dates: [
      { champ: 'details.assurance', libelle: 'assurance' },
      { champ: 'details.visite', libelle: 'visite technique' },
      { champ: 'details.vignette', libelle: 'vignette' },
    ],
  },
  controle: {
    onglet: 'Contrôles', icone: 'shield-search', couleur: '#B91C1C', nouveau: 'Nouveau contrôle ou litige',
    aide: 'Hygiène, inspection du travail, impôts, CNPS, mairie, procès : objet, suite donnée, amende.',
    labels: { titre: 'Objet', organisme: 'Administration / partie', date_debut: 'Date', date_expiration: 'Prochaine étape le', montant: 'Amende / montant (F)', suite: 'Suite donnée' },
    champs: ['organisme', 'date_debut', 'montant', 'details.suite', 'date_expiration'],
    dates: [{ champ: 'date_expiration', libelle: 'prochaine étape' }],
    statuts: ['ouvert', 'clos'],
  },
  groupe: {
    onglet: 'Groupe', icone: 'folder-multiple-outline', couleur: '#64748B', nouveau: 'Nouveau document du groupe',
    aide: 'Déclarations déposées (DISA, CNPS, impôts), statuts, procès-verbaux, documents communs aux sociétés.',
    labels: { titre: 'Document', organisme: 'Déposé auprès de', numero: 'Référence / année', date_debut: 'Déposé le', date_expiration: 'Valable jusqu\'au' },
    champs: ['organisme', 'numero', 'date_debut', 'date_expiration'],
    dates: [{ champ: 'date_expiration', libelle: 'expire' }],
  },
}
export const ORDRE_TYPES = ['document', 'contrat', 'partenaire', 'vehicule', 'controle', 'groupe']

export const PERIODICITES = [
  { valeur: 'mensuel', label: 'Par mois' },
  { valeur: 'trimestriel', label: 'Par trimestre' },
  { valeur: 'annuel', label: 'Par an' },
  { valeur: 'unique', label: 'Une fois' },
]

export const DELAI_EXPIRATION = 30      // jours avant une expiration : « bientôt »
export const DELAIS_NOTIF_EXPIRATION = [30, 7, 0]
export const DELAIS_NOTIF_DECLARATION = [7, 0]

const JOUR_MS = 86400000
const iso = t => new Date(t).toISOString().slice(0, 10)
const tDe = d => Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`)
export const ajouterJours = (date, n) => iso(tDe(date) + n * JOUR_MS)
export const joursEntre = (de, a) => Math.round((tDe(a) - tDe(de)) / JOUR_MS)
const dateValide = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) && !Number.isNaN(tDe(d))

/** Valeur d'un champ, colonne ou « details.x ». */
export function valeurChamp(element, champ) {
  if (champ.startsWith('details.')) return element?.details?.[champ.slice(8)] ?? null
  return element?.[champ] ?? null
}

/** Élément en cours (pas terminé, pas clos) : seuls ceux-là sont surveillés. */
export const enCours = e => !['termine', 'clos'].includes(e?.statut)

/** 'expire' (date passée), 'bientot' (≤ 30 j), 'ok', ou null sans date. */
export function etatDate(date, aujourdhui, delai = DELAI_EXPIRATION) {
  if (!dateValide(date)) return null
  const j = joursEntre(aujourdhui, date)
  if (j < 0) return 'expire'
  if (j <= delai) return 'bientot'
  return 'ok'
}

/** Dates surveillées d'un élément : [{ date, libelle, champ }]. */
export function datesSurveillees(element) {
  const type = TYPES[element?.type]
  if (!type || !enCours(element)) return []
  return type.dates
    .map(d => ({ date: valeurChamp(element, d.champ), libelle: d.libelle, champ: d.champ }))
    .filter(d => dateValide(d.date))
    .map(d => ({ ...d, date: String(d.date).slice(0, 10) }))
}

/** Le pire état d'un élément (pour sa pastille) : expire > bientot > ok. */
export function etatElement(element, aujourdhui) {
  const etats = datesSurveillees(element).map(d => etatDate(d.date, aujourdhui))
  if (etats.includes('expire')) return 'expire'
  if (etats.includes('bientot')) return 'bientot'
  return etats.length ? 'ok' : null
}

// ── Calendrier des déclarations ──────────────────────────────────────────────

const pad = v => String(v).padStart(2, '0')
const dernierJour = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate()
const dateDuMois = (a, m, jour) => `${a}-${pad(m)}-${pad(Math.min(jour, dernierJour(a, m)))}`
const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « novembre 2026 », « 4e trimestre 2026 », « année 2026 ». */
export function libellePeriode(periode) {
  const s = String(periode)
  if (/^\d{4}-\d{2}$/.test(s)) return `${NOMS_MOIS[Number(s.slice(5)) - 1]} ${s.slice(0, 4)}`
  if (/^\d{4}-T[1-4]$/.test(s)) return `${s.slice(6) === '1' ? '1er' : `${s.slice(6)}e`} trimestre ${s.slice(0, 4)}`
  return `année ${s}`
}

/**
 * Occurrences d'une échéance dont la date limite tombe entre `debut` et `fin`
 * (inclus) : [{ periode, date }].
 *   mensuel     : période AAAA-MM, avant le `jour` du mois suivant ;
 *   trimestriel : période AAAA-Tn, avant le `jour` du mois qui suit le trimestre ;
 *   annuel      : période AAAA, avant le `jour`/`mois` de l'année suivante.
 */
export function occurrences(echeance, debut, fin) {
  const sortie = []
  if (!echeance?.actif && echeance?.actif !== undefined) return sortie
  const jour = Number(echeance?.jour) || 0
  if (jour < 1) return sortie
  const a0 = Number(debut.slice(0, 4)) - 1
  const a1 = Number(fin.slice(0, 4)) + 1
  for (let a = a0; a <= a1; a += 1) {
    if (echeance.periodicite === 'mensuel') {
      for (let m = 1; m <= 12; m += 1) {
        const mp = m === 12 ? 1 : m + 1
        const ap = m === 12 ? a + 1 : a
        sortie.push({ periode: `${a}-${pad(m)}`, date: dateDuMois(ap, mp, jour) })
      }
    } else if (echeance.periodicite === 'trimestriel') {
      for (let t = 1; t <= 4; t += 1) {
        const mp = t === 4 ? 1 : t * 3 + 1
        const ap = t === 4 ? a + 1 : a
        sortie.push({ periode: `${a}-T${t}`, date: dateDuMois(ap, mp, jour) })
      }
    } else if (echeance.periodicite === 'annuel') {
      const m = Number(echeance.mois) || 1
      sortie.push({ periode: String(a), date: dateDuMois(a + 1, m, jour) })
    }
  }
  return sortie.filter(o => o.date >= debut && o.date <= fin).sort((x, y) => x.date.localeCompare(y.date))
}

const cleFaite = (echeanceId, periode, marque) => `${echeanceId}|${periode}|${marque}`

/** Index des déclarations faites. */
export function indexFaites(faites = []) {
  return new Set((faites || []).map(f => cleFaite(f.echeance_id, f.periode, f.marque)))
}

/**
 * Déclarations à suivre : chaque occurrence non faite pour au moins une société,
 * en retard (jusqu'à `retardMax` jours) ou à venir (jusqu'à `horizon` jours).
 * @returns {{echeance, periode, date, delai, marquesAFaire: string[], marquesFaites: string[]}[]}
 */
export function declarationsASuivre({ echeances = [], faites = [], aujourdhui, horizon = 45, retardMax = 120 }) {
  const fait = indexFaites(faites)
  const sortie = []
  for (const e of echeances || []) {
    if (e.actif === false) continue
    const marques = Array.isArray(e.marques) && e.marques.length ? e.marques : ['samer', 'alkayan']
    // Une échéance ajoutée aujourd'hui ne rappelle pas les mois d'avant son ajout.
    const plusTot = ajouterJours(aujourdhui, -retardMax)
    const cree = dateValide(e.created_at) ? String(e.created_at).slice(0, 10) : null
    const debut = cree && cree > plusTot ? cree : plusTot
    for (const o of occurrences({ ...e, actif: true }, debut, ajouterJours(aujourdhui, horizon))) {
      const marquesFaites = marques.filter(m => fait.has(cleFaite(e.id, o.periode, m)))
      const marquesAFaire = marques.filter(m => !marquesFaites.includes(m))
      if (!marquesAFaire.length && o.date < aujourdhui) continue
      sortie.push({ echeance: e, periode: o.periode, date: o.date, delai: joursEntre(aujourdhui, o.date), marquesAFaire, marquesFaites })
    }
  }
  return sortie.sort((x, y) => x.date.localeCompare(y.date) || String(x.echeance.titre).localeCompare(String(y.echeance.titre)))
}

// ── Rappels : écran, calendrier, notifications ───────────────────────────────

/**
 * Tout ce qui demande l'attention, du plus urgent au plus lointain :
 * expirations (en retard ou à moins de `horizonExpiration` jours) et
 * déclarations pas faites (en retard ou à moins de `horizonDeclaration` jours).
 * @returns {{cle, sorte: 'expiration'|'declaration', date, delai, titre, detail, type?, element?, echeance?}[]}
 */
export function rappels({ elements = [], echeances = [], faites = [], aujourdhui, horizonExpiration = 365, horizonDeclaration = 45 }) {
  const sortie = []
  for (const e of elements || []) {
    for (const d of datesSurveillees(e)) {
      const delai = joursEntre(aujourdhui, d.date)
      if (delai > horizonExpiration) continue
      sortie.push({
        cle: `exp-${e.id}-${d.champ}-${d.date}`, sorte: 'expiration', date: d.date, delai, type: e.type, element: e,
        titre: `${e.titre} : ${d.libelle}`,
        detail: [e.organisme, e.marque ? nomSociete(e.marque) : null].filter(Boolean).join(' · '),
      })
    }
  }
  for (const x of declarationsASuivre({ echeances, faites, aujourdhui, horizon: horizonDeclaration })) {
    sortie.push({
      cle: `decl-${x.echeance.id}-${x.periode}`, sorte: 'declaration', date: x.date, delai: x.delai, echeance: x.echeance,
      titre: `${x.echeance.titre} (${libellePeriode(x.periode)})`,
      detail: `À faire : ${x.marquesAFaire.map(nomSociete).join(', ')}${x.echeance.a_confirmer ? ' · date à confirmer' : ''}`,
    })
  }
  return sortie.sort((a, b) => a.date.localeCompare(b.date) || a.titre.localeCompare(b.titre))
}

/** « dans 12 jours », « aujourd'hui », « depuis 3 jours ». */
export function libelleDelai(delai) {
  if (delai === 0) return 'aujourd\'hui'
  if (delai === 1) return 'demain'
  if (delai > 0) return `dans ${delai} jours`
  return delai === -1 ? 'depuis hier' : `depuis ${-delai} jours`
}

/**
 * Rappels à notifier aujourd'hui : expirations à J-30, J-7, J0 ; déclarations
 * à J-7 et J0. Chaque clé ne part qu'une fois (table admin_rappels_envoyes).
 */
export function rappelsANotifier({ elements, echeances, faites, aujourdhui }) {
  return rappels({ elements, echeances, faites, aujourdhui, horizonExpiration: 30, horizonDeclaration: 7 })
    .filter(r => (r.sorte === 'expiration' ? DELAIS_NOTIF_EXPIRATION : DELAIS_NOTIF_DECLARATION).includes(r.delai))
    .map(r => ({ ...r, cleEnvoi: `${r.cle}-J${r.delai}` }))
}

/** Un message pour tous les rappels du jour (null s'il n'y en a pas). */
export function messageRappels(liste = []) {
  if (!liste.length) return null
  if (liste.length === 1) {
    const r = liste[0]
    return { titre: `🏛️ ${r.titre}`, corps: `${r.date ? `Le ${formatDate(r.date)} (${libelleDelai(r.delai)})` : ''}${r.detail ? ` · ${r.detail}` : ''}` }
  }
  const tete = liste.slice(0, 3).map(r => `${r.titre} (${libelleDelai(r.delai)})`).join(' ; ')
  return { titre: `🏛️ Administration : ${liste.length} rappels`, corps: liste.length > 3 ? `${tete} ; et ${liste.length - 3} autres.` : `${tete}.` }
}

/** AAAA-MM-JJ → JJ/MM/AAAA. */
export function formatDate(date) {
  if (!dateValide(date)) return ''
  const [a, m, j] = String(date).slice(0, 10).split('-')
  return `${j}/${m}/${a}`
}

// ── Saisie ───────────────────────────────────────────────────────────────────

/**
 * Contrôle et nettoie un formulaire d'élément. Les champs vides deviennent null.
 * @returns {{ligne: object|null, erreurs: string[]}}
 */
export function validerElement(form, type) {
  const def = TYPES[type]
  if (!def) return { ligne: null, erreurs: ['Type de dossier inconnu.'] }
  const erreurs = []
  const titre = String(form?.titre || '').trim()
  if (!titre) erreurs.push('Donnez un nom à ce dossier.')
  const vide = v => (v === undefined || v === null || String(v).trim() === '' ? null : v)
  const details = {}
  const ligne = { type, titre, marque: vide(form?.marque), restaurant_id: vide(form?.restaurant_id), note: vide(form?.note) }
  for (const champ of def.champs) {
    const v = vide(valeurChamp(form, champ))
    if (champ.startsWith('details.')) details[champ.slice(8)] = v
    else ligne[champ] = v
  }
  ligne.details = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null))
  for (const champ of def.champs) {
    const v = valeurChamp({ ...ligne, details: ligne.details }, champ)
    const estDate = champ.startsWith('date_') || def.dates.some(d => d.champ === champ)
    if (v !== null && estDate && !dateValide(v)) erreurs.push(`Date invalide : ${def.labels[champ.replace('details.', '')] || champ}.`)
  }
  if (ligne.montant !== undefined && ligne.montant !== null) {
    const m = parseInt(String(ligne.montant).replace(/[^\d]/g, ''), 10)
    if (!Number.isFinite(m)) erreurs.push('Montant invalide.')
    else ligne.montant = m
  }
  if (def.statuts) ligne.statut = def.statuts.includes(form?.statut) ? form.statut : def.statuts[0]
  else ligne.statut = form?.statut === 'termine' ? 'termine' : 'actif'
  ligne.fichiers = Array.isArray(form?.fichiers) ? form.fichiers.filter(f => f?.url) : []
  return { ligne: erreurs.length ? null : ligne, erreurs }
}

/** Champ date (colonne ou details) ? */
export function estChampDate(type, champ) {
  const def = TYPES[type]
  return champ.startsWith('date_') || !!def?.dates.some(d => d.champ === champ)
}
