// ──────────────────────────────────────────────────────────────────────────────
// Tests de lib/contrats.js — les contrats de travail du personnel.
//
// Deux pièges justifient ce fichier. D'abord l'arithmétique des mois : 3 mois
// après le 31 janvier n'existe pas le 31 avril. Ensuite la désactivation
// automatique, qui archive un travailleur : une erreur ici sort quelqu'un des
// effectifs sans que personne l'ait demandé.
// ──────────────────────────────────────────────────────────────────────────────
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  TYPES_CONTRAT, DUREES_MOIS, PALIERS_ALERTE, MOTIFS_RUPTURE, contratsSignes, estGenere,
  calculerDateFin, contratDuParcours, typeSelonAnciennete, stageDepasseDouzeMois, finEffective, statutContrat, contratEnCours,
  joursRestants, palierAEnvoyer, doitEtreDesactive, validerFormulaireContrat,
  formatFR, ordinalFR, rangParType, contratAffiche, validerCloture, validerDureeLibre,
  compterContrats, correspondFiltreContrat, expireBientot, progressionContrat, resumeContrats,
} from './contrats.js'

const CDD = {
  type: 'CDD', date_debut: '2026-04-16', date_fin: '2026-10-16',
  duree_mois: 6, cloture_le: null, rappels_envoyes: [],
}
const CDI = {
  type: 'CDI', date_debut: '2026-01-05', date_fin: null,
  duree_mois: null, cloture_le: null, rappels_envoyes: [],
}

describe('constantes', () => {
  test('les trois types et rien d\'autre', () => {
    assert.deepEqual(TYPES_CONTRAT, ['Stage', 'CDD', 'CDI'])
  })
  test('les paliers, du plus lointain au plus proche', () => {
    assert.deepEqual(PALIERS_ALERTE, [7, 3, 1])
  })
})

describe('calculerDateFin', () => {
  // Règle de l'utilisateur (12/11/2026) : un contrat qui commence le 25 finit
  // le 24, n mois plus tard. Le suivant commence le lendemain, sans chevauchement.
  test('6 mois à partir du 25/01 finissent le 24/07', () => {
    assert.equal(calculerDateFin('2026-01-25', 6), '2026-07-24')
  })
  test('6 mois après le 16/04/2026 finissent le 15/10', () => {
    assert.equal(calculerDateFin('2026-04-16', 6), '2026-10-15')
  })
  test('12 mois franchissent l\'année', () => {
    assert.equal(calculerDateFin('2026-08-18', 12), '2027-08-17')
  })
  test('3 mois après le 20/11 franchissent l\'année', () => {
    assert.equal(calculerDateFin('2026-11-20', 3), '2027-02-19')
  })
  test('un contrat qui commence le 1er finit le dernier jour du mois', () => {
    assert.equal(calculerDateFin('2026-03-01', 1), '2026-03-31')
    assert.equal(calculerDateFin('2026-01-01', 12), '2026-12-31')
  })
  // Le 31 avril n'existe pas : la fin retombe sur le dernier jour du mois.
  test('un 31 qui tombe sur un mois de 30 jours finit le 30', () => {
    assert.equal(calculerDateFin('2026-01-31', 3), '2026-04-30')
  })
  test('un 30 qui tombe sur février bissextile finit le 29', () => {
    assert.equal(calculerDateFin('2027-11-30', 3), '2028-02-29')
  })
  test('sans durée, pas de date', () => {
    assert.equal(calculerDateFin('2026-04-16', null), '')
    assert.equal(calculerDateFin('', 6), '')
  })
})

describe('typeSelonAnciennete', () => {
  const embauche = '2025-01-25'
  test('moins d\'un an : Stage', () => {
    assert.equal(typeSelonAnciennete(embauche, '2025-06-01'), 'Stage')
    assert.equal(typeSelonAnciennete(embauche, '2026-01-24'), 'Stage')
  })
  test('de 1 à 3 ans : CDD', () => {
    assert.equal(typeSelonAnciennete(embauche, '2026-01-25'), 'CDD')
    assert.equal(typeSelonAnciennete(embauche, '2028-01-24'), 'CDD')
  })
  test('plus de 3 ans : CDI', () => {
    assert.equal(typeSelonAnciennete(embauche, '2028-01-25'), 'CDI')
  })
  test('sans date d\'embauche : pas de proposition', () => {
    assert.equal(typeSelonAnciennete('', '2026-01-25'), null)
  })
})

describe('contratDuParcours', () => {
  const embauche = '2025-01-25'
  const jour = '2026-11-29'
  const calc = (type, dureeMois, contratsExistants = [], aujourdhui = jour) =>
    contratDuParcours({ type, dureeMois, dateEmbauche: embauche, contratsExistants, aujourdhui })

  test('CDD de 6 mois après un an de stage : seul le 2e CDD, celui en cours', () => {
    const c = calc('CDD', 6)
    assert.equal(c.date_debut, '2026-07-25')
    assert.equal(c.date_fin, '2027-01-24')
    assert.equal(c.duree_mois, 6)
    assert.equal(c.rang, 2)
    assert.equal(c.termine, false)
  })
  test('stage de 3 mois en cours d\'année : le 4e contrat de stage', () => {
    const c = calc('Stage', 3, [], '2025-11-10')
    assert.equal(c.date_debut, '2025-10-25')
    assert.equal(c.date_fin, '2026-01-24')
    assert.equal(c.rang, 4)
  })
  test('premier stage tout juste embauché : 1er contrat', () => {
    const c = calc('Stage', 6, [], '2025-02-01')
    assert.deepEqual([c.date_debut, c.date_fin, c.rang], ['2025-01-25', '2025-07-24', 1])
  })
  test('le dernier CDD est coupé à la fin des 2 ans', () => {
    const c = calc('CDD', 9, [], '2027-11-01')
    assert.equal(c.date_debut, '2027-07-25')
    assert.equal(c.date_fin, '2028-01-24')
    assert.equal(c.duree_mois, 6)
    assert.equal(c.rang, 3)
    assert.equal(c.limite, '2028-01-24')
  })
  test('le stage est coupé à 1 an', () => {
    const c = calc('Stage', 5, [], '2025-12-20')
    assert.deepEqual([c.date_debut, c.date_fin, c.duree_mois, c.rang], ['2025-11-25', '2026-01-24', 2, 3])
  })
  test('stage choisi alors que l\'année est finie : dernier stage, signalé terminé', () => {
    const c = calc('Stage', 6)
    assert.equal(c.date_fin, '2026-01-24')
    assert.equal(c.termine, true)
  })
  test('suit le dernier contrat enregistré et continue sa numérotation', () => {
    const existants = [
      { id: 'd1', type: 'CDD', statut: 'signe', date_debut: '2026-01-25', date_fin: '2026-04-24', donnees: { rang: 1 } },
    ]
    const c = calc('CDD', 3, existants, '2026-05-10')
    assert.deepEqual([c.date_debut, c.date_fin, c.rang], ['2026-04-25', '2026-07-24', 2])
  })
  test('un contrat annulé ne compte pas', () => {
    const existants = [
      { id: 'd1', type: 'CDD', statut: 'annule', date_debut: '2026-01-25', date_fin: '2026-07-24' },
    ]
    const c = calc('CDD', 6, existants, '2026-02-10')
    assert.deepEqual([c.date_debut, c.rang], ['2026-01-25', 1])
  })
  test('embauché directement en CDD : dès l\'embauche', () => {
    const c = calc('CDD', 6, [], '2025-03-01')
    assert.deepEqual([c.date_debut, c.rang], ['2025-01-25', 1])
  })
  test('CDI après le parcours : commence à la fin des 2 ans de CDD, sans fin', () => {
    const c = calc('CDI', null, [], '2028-03-01')
    assert.deepEqual([c.date_debut, c.date_fin, c.rang], ['2028-01-25', null, 1])
  })
  test('sans durée ou sans aucune date : rien', () => {
    assert.equal(calc('CDD', null), null)
    assert.equal(contratDuParcours({ type: 'CDD', dureeMois: 6, dateEmbauche: '', contratsExistants: [], aujourdhui: jour }), null)
  })
})

describe('stageDepasseDouzeMois', () => {
  test('12 mois pile (du 25/01 au 24/01) ne dépassent pas', () => {
    assert.equal(stageDepasseDouzeMois('2026-01-25', '2027-01-24'), false)
  })
  test('un jour de plus dépasse', () => {
    assert.equal(stageDepasseDouzeMois('2026-01-25', '2027-01-25'), true)
  })
  test('sans dates : pas d\'alerte', () => {
    assert.equal(stageDepasseDouzeMois('', '2027-01-25'), false)
    assert.equal(stageDepasseDouzeMois('2026-01-25', null), false)
  })
})

describe('finEffective', () => {
  test('un CDD non clôturé finit à sa date de fin', () => {
    assert.equal(finEffective(CDD), '2026-10-16')
  })
  test('une clôture anticipée prime sur la date de fin', () => {
    assert.equal(finEffective({ ...CDD, cloture_le: '2026-06-02' }), '2026-06-02')
  })
  test('un CDI n\'a pas de fin', () => {
    assert.equal(finEffective(CDI), null)
  })
})

describe('statutContrat', () => {
  test('en cours pendant la période', () => {
    assert.equal(statutContrat(CDD, '2026-08-18'), 'en_cours')
  })
  test('en cours le jour même de la fin — le dernier jour est travaillé', () => {
    assert.equal(statutContrat(CDD, '2026-10-16'), 'en_cours')
  })
  // Le premier jour d'un contrat est un jour travaillé, au même titre que le
  // dernier. C'est cette symétrie qu'un `<=` casse silencieusement.
  test('en cours le jour même du début', () => {
    assert.equal(statutContrat(CDD, '2026-04-16'), 'en_cours')
  })
  test('expiré le lendemain de la fin', () => {
    assert.equal(statutContrat(CDD, '2026-10-17'), 'expire')
  })
  test('à venir avant le début', () => {
    assert.equal(statutContrat(CDD, '2026-04-15'), 'a_venir')
  })
  test('rompu après une clôture anticipée', () => {
    assert.equal(statutContrat({ ...CDD, cloture_le: '2026-06-02' }, '2026-08-18'), 'rompu')
  })
  test('un CDI reste en cours indéfiniment', () => {
    assert.equal(statutContrat(CDI, '2030-01-01'), 'en_cours')
  })
})

describe('contratEnCours', () => {
  const historique = [
    { type: 'Stage', date_debut: '2026-01-15', date_fin: '2026-04-14', duree_mois: 3, cloture_le: null, rappels_envoyes: [] },
    CDD,
  ]
  test('retourne celui qui couvre la date', () => {
    assert.equal(contratEnCours(historique, '2026-08-18').type, 'CDD')
    assert.equal(contratEnCours(historique, '2026-02-01').type, 'Stage')
  })
  test('rien entre deux contrats', () => {
    assert.equal(contratEnCours(historique, '2026-04-15'), null)
  })
  test('rien sur une liste vide', () => {
    assert.equal(contratEnCours([], '2026-08-18'), null)
  })
})

describe('joursRestants', () => {
  test('compte les jours jusqu\'à la fin', () => {
    assert.equal(joursRestants(CDD, '2026-10-09'), 7)
  })
  test('zéro le dernier jour', () => {
    assert.equal(joursRestants(CDD, '2026-10-16'), 0)
  })
  test('négatif après la fin', () => {
    assert.equal(joursRestants(CDD, '2026-10-20'), -4)
  })
  test('un CDI n\'a pas d\'échéance', () => {
    assert.equal(joursRestants(CDI, '2026-10-09'), null)
  })
})

describe('palierAEnvoyer', () => {
  // Fin du CDD : 16/10/2026. Alertes une semaine avant, 3 jours avant, la veille.
  test('J-7 pile', () => {
    assert.equal(palierAEnvoyer(CDD, '2026-10-09'), 7)
  })
  test('J-3 pile, si J-7 est déjà parti', () => {
    assert.equal(palierAEnvoyer({ ...CDD, rappels_envoyes: [7] }, '2026-10-13'), 3)
  })
  test('la veille, si J-7 et J-3 sont partis', () => {
    assert.equal(palierAEnvoyer({ ...CDD, rappels_envoyes: [7, 3] }, '2026-10-15'), 1)
  })
  test('rien si le palier est déjà parti', () => {
    assert.equal(palierAEnvoyer({ ...CDD, rappels_envoyes: [7] }, '2026-10-09'), null)
  })
  // Contrat saisi tardivement : on ne rate pas le coche, on envoie le palier
  // applicable le plus serré plutôt que d'attendre la veille.
  test('contrat saisi à 5 jours de la fin : envoie J-7', () => {
    assert.equal(palierAEnvoyer(CDD, '2026-10-11'), 7)
  })
  test('à 2 jours, J-7 parti : envoie J-3', () => {
    assert.equal(palierAEnvoyer({ ...CDD, rappels_envoyes: [7] }, '2026-10-14'), 3)
  })
  test('le dernier jour, la veille ratée : envoie quand même', () => {
    assert.equal(palierAEnvoyer({ ...CDD, rappels_envoyes: [7, 3] }, '2026-10-16'), 1)
  })
  test('rien à J-10, c\'est trop tôt', () => {
    assert.equal(palierAEnvoyer(CDD, '2026-10-06'), null)
  })
  test('rien après la date de fin', () => {
    assert.equal(palierAEnvoyer(CDD, '2026-10-17'), null)
  })
  test('rien pour un contrat clôturé', () => {
    assert.equal(palierAEnvoyer({ ...CDD, cloture_le: '2026-06-02' }, '2026-10-09'), null)
  })
  test('rien pour un CDI', () => {
    assert.equal(palierAEnvoyer(CDI, '2026-10-09'), null)
  })
})

describe('contratsSignes', () => {
  // Seul un contrat signé (ou saisi à l'ancienne, sans statut) fait foi :
  // jauge, alertes, désactivation. Les autres sont des contrats en circuit.
  test('garde signe et les lignes sans statut', () => {
    const liste = [
      { id: 'a', statut: 'signe' }, { id: 'b' }, { id: 'c', statut: 'a_signer' },
      { id: 'd', statut: 'signe_a_verifier' }, { id: 'e', statut: 'refuse' }, { id: 'f', statut: 'annule' },
    ]
    assert.deepEqual(contratsSignes(liste).map(c => c.id), ['a', 'b'])
  })
  test('liste vide ou absente', () => {
    assert.deepEqual(contratsSignes(null), [])
  })
})

describe('estGenere', () => {
  test('un contrat issu d\'un modèle', () => {
    assert.equal(estGenere({ modele: 'CDD' }), true)
  })
  test('un contrat papier photographié', () => {
    assert.equal(estGenere({ photo_url: 'x' }), false)
  })
})

describe('doitEtreDesactive', () => {
  test('contrat expiré et rien derrière', () => {
    assert.equal(doitEtreDesactive([CDD], '2026-10-17'), true)
  })
  test('pas le dernier jour du contrat', () => {
    assert.equal(doitEtreDesactive([CDD], '2026-10-16'), false)
  })
  // Sans cette règle, le premier passage du cron archivait 130 personnes.
  test('aucun contrat enregistré : on ne touche à rien', () => {
    assert.equal(doitEtreDesactive([], '2026-10-17'), false)
  })
  test('un CDI ne s\'éteint jamais', () => {
    assert.equal(doitEtreDesactive([CDI], '2030-01-01'), false)
  })
  test('le contrat suivant en continuité protège', () => {
    const suivant = { type: 'CDD', date_debut: '2026-10-17', date_fin: '2027-04-17', duree_mois: 6, cloture_le: null, rappels_envoyes: [] }
    assert.equal(doitEtreDesactive([CDD, suivant], '2026-10-17'), false)
  })
  // Le RH a signalé la continuité : l'app n'a pas à archiver puis à lui faire
  // cliquer « Réactiver » trois jours plus tard.
  test('un contrat futur avec trois jours de battement protège aussi', () => {
    const suivant = { type: 'CDD', date_debut: '2026-10-20', date_fin: '2027-04-20', duree_mois: 6, cloture_le: null, rappels_envoyes: [] }
    assert.equal(doitEtreDesactive([CDD, suivant], '2026-10-17'), false)
  })
  test('un contrat rompu et rien derrière : désactivation', () => {
    assert.equal(doitEtreDesactive([{ ...CDD, cloture_le: '2026-06-02' }], '2026-06-03'), true)
  })
})

describe('validerFormulaireContrat', () => {
  const base = { type: 'CDD', date_debut: '2026-04-16', date_fin: '2026-10-16', duree_mois: 6, photo_url: 'https://x/c.jpg' }

  test('un formulaire complet passe', () => {
    assert.deepEqual(validerFormulaireContrat(base), { ok: true, erreur: null })
  })
  test('sans photo, refusé', () => {
    const r = validerFormulaireContrat({ ...base, photo_url: null })
    assert.equal(r.ok, false)
    assert.match(r.erreur, /photo du contrat/i)
  })
  test('sans type, refusé', () => {
    assert.equal(validerFormulaireContrat({ ...base, type: null }).ok, false)
  })
  test('sans date de début, refusé', () => {
    assert.equal(validerFormulaireContrat({ ...base, date_debut: '' }).ok, false)
  })
  test('un CDD sans date de fin, refusé', () => {
    const r = validerFormulaireContrat({ ...base, date_fin: '', duree_mois: null })
    assert.equal(r.ok, false)
    assert.match(r.erreur, /date de fin/i)
  })
  test('un CDI n\'a besoin ni de fin ni de durée', () => {
    const r = validerFormulaireContrat({ type: 'CDI', date_debut: '2026-04-16', date_fin: '', duree_mois: null, photo_url: 'https://x/c.jpg' })
    assert.deepEqual(r, { ok: true, erreur: null })
  })
  test('un CDI avec une date de fin, refusé', () => {
    const r = validerFormulaireContrat({ type: 'CDI', date_debut: '2026-04-16', date_fin: '2026-10-16', duree_mois: null, photo_url: 'https://x/c.jpg' })
    assert.equal(r.ok, false)
    assert.match(r.erreur, /CDI/i)
  })
  test('une fin avant le début, refusé', () => {
    const r = validerFormulaireContrat({ ...base, date_fin: '2026-01-01' })
    assert.equal(r.ok, false)
    assert.match(r.erreur, /après/i)
  })
})

describe('formatFR', () => {
  test('convertit en jour/mois/année', () => {
    assert.equal(formatFR('2026-10-16'), '16/10/2026')
  })
  test('chaîne vide si rien', () => {
    assert.equal(formatFR(null), '')
    assert.equal(formatFR(''), '')
  })
})

describe('ordinalFR', () => {
  test('1 donne 1er', () => {
    assert.equal(ordinalFR(1), '1er')
  })
  test('les autres prennent e', () => {
    assert.equal(ordinalFR(2), '2e')
    assert.equal(ordinalFR(3), '3e')
    assert.equal(ordinalFR(11), '11e')
  })
})

describe('DUREES_MOIS', () => {
  test('propose 1, 2, 3, 6 et 12 mois', () => {
    assert.deepEqual(DUREES_MOIS, [1, 2, 3, 6, 12])
  })
})

describe('MOTIFS_RUPTURE', () => {
  test('les quatre motifs, dans l\'ordre', () => {
    assert.deepEqual(MOTIFS_RUPTURE, ['Démission', 'Renvoi', 'Fin anticipée', 'Autre'])
  })
})

// Un parcours réaliste : 3 stages puis un CDD. C'est le cas décrit par
// l'utilisateur, il sert de fixture à tous les tests de rang et d'affichage.
const S1 = { id: 's1', type: 'Stage', date_debut: '2026-01-16', date_fin: '2026-04-15', cloture_le: null, rappels_envoyes: [] }
const S2 = { id: 's2', type: 'Stage', date_debut: '2026-04-16', date_fin: '2026-08-15', cloture_le: null, rappels_envoyes: [] }
const S3 = { id: 's3', type: 'Stage', date_debut: '2026-08-16', date_fin: '2027-02-15', cloture_le: null, rappels_envoyes: [] }
const D1 = { id: 'd1', type: 'CDD',   date_debut: '2027-02-16', date_fin: '2027-08-15', cloture_le: null, rappels_envoyes: [] }
const PARCOURS = [S1, S2, S3, D1]

describe('rangParType', () => {
  test('les stages se numérotent entre eux', () => {
    assert.equal(rangParType(PARCOURS, S1), 1)
    assert.equal(rangParType(PARCOURS, S2), 2)
    assert.equal(rangParType(PARCOURS, S3), 3)
  })
  test('le passage en CDD repart à 1', () => {
    assert.equal(rangParType(PARCOURS, D1), 1)
  })
  test('l\'ordre de la liste ne change rien, seule la date de début compte', () => {
    assert.equal(rangParType([S3, S1, S2], S2), 2)
  })
  test('0 pour un contrat absent de la liste', () => {
    assert.equal(rangParType(PARCOURS, { id: 'x', type: 'Stage', date_debut: '2025-01-01' }), 0)
  })
  test('0 sans contrat', () => {
    assert.equal(rangParType(PARCOURS, null), 0)
  })
  test('le numéro enregistré sur le contrat prime, les suivants continuent', () => {
    const D2 = { id: 'd2', type: 'CDD', date_debut: '2027-08-16', donnees: { rang: 3 } }
    const D3 = { id: 'd3', type: 'CDD', date_debut: '2028-02-16' }
    assert.equal(rangParType([...PARCOURS, D2, D3], D2), 3)
    assert.equal(rangParType([...PARCOURS, D2, D3], D3), 4)
  })
  test('un contrat annulé ne prend pas de numéro', () => {
    const X = { id: 'x', type: 'Stage', statut: 'annule', date_debut: '2026-01-01' }
    assert.equal(rangParType([X, ...PARCOURS], S1), 1)
  })
})

describe('contratAffiche', () => {
  test('le contrat en cours prime sur tout', () => {
    assert.equal(contratAffiche(PARCOURS, '2026-09-01')?.id, 's3')
  })
  test('sans contrat, null', () => {
    assert.equal(contratAffiche([], '2026-09-01'), null)
  })
  // La décision explicite de la spec : pendant la période creuse, on montre le
  // contrat fini, pas celui qui n'a pas encore commencé.
  test('contrat fini et suivant pas démarré : on montre le fini', () => {
    const fini = { id: 'f', type: 'CDD', date_debut: '2026-04-16', date_fin: '2026-08-15', cloture_le: null }
    const futur = { id: 'v', type: 'CDD', date_debut: '2026-09-01', date_fin: '2027-03-01', cloture_le: null }
    assert.equal(contratAffiche([fini, futur], '2026-08-20')?.id, 'f')
  })
  test('le plus récemment terminé, pas le plus ancien', () => {
    assert.equal(contratAffiche([S1, S2], '2026-09-01')?.id, 's2')
  })
  test('un contrat rompu compte comme terminé', () => {
    const rompu = { id: 'r', type: 'CDD', date_debut: '2026-01-01', date_fin: '2026-12-31', cloture_le: '2026-06-02' }
    assert.equal(contratAffiche([rompu], '2026-08-20')?.id, 'r')
  })
  test('rien que des contrats à venir : on montre le plus proche', () => {
    const a = { id: 'a', type: 'CDD', date_debut: '2026-09-01', date_fin: '2027-03-01', cloture_le: null }
    const b = { id: 'b', type: 'CDD', date_debut: '2027-04-01', date_fin: '2027-10-01', cloture_le: null }
    assert.equal(contratAffiche([b, a], '2026-08-20')?.id, 'a')
  })
})

describe('validerCloture', () => {
  const CDD_C = { type: 'CDD', date_debut: '2026-04-16', date_fin: '2026-10-16', cloture_le: null }
  test('une date dans les bornes avec motif, accepté', () => {
    assert.equal(validerCloture(CDD_C, '2026-06-02', 'Démission').ok, true)
  })
  test('sans motif, refusé', () => {
    const r = validerCloture(CDD_C, '2026-06-02', '')
    assert.equal(r.ok, false)
    assert.match(r.erreur, /motif/i)
  })
  test('sans date, refusé', () => {
    assert.equal(validerCloture(CDD_C, '', 'Démission').ok, false)
  })
  test('avant le début, refusé et le message cite la date', () => {
    const r = validerCloture(CDD_C, '2026-01-01', 'Démission')
    assert.equal(r.ok, false)
    assert.ok(r.erreur.includes('16/04/2026'))
  })
  test('après la fin, refusé et le message cite les deux bornes', () => {
    const r = validerCloture(CDD_C, '2026-12-01', 'Démission')
    assert.equal(r.ok, false)
    assert.ok(r.erreur.includes('16/04/2026'))
    assert.ok(r.erreur.includes('16/10/2026'))
  })
  test('un contrat déjà rompu, refusé', () => {
    const r = validerCloture({ ...CDD_C, cloture_le: '2026-05-01' }, '2026-06-02', 'Démission')
    assert.equal(r.ok, false)
    assert.match(r.erreur, /déjà rompu/i)
  })
  test('un CDI peut être rompu à n\'importe quelle date après son début', () => {
    const CDI_C = { type: 'CDI', date_debut: '2026-03-01', date_fin: null, cloture_le: null }
    assert.equal(validerCloture(CDI_C, '2030-01-01', 'Démission').ok, true)
  })
})

describe('validerDureeLibre', () => {
  test('4 mois, accepté', () => {
    assert.deepEqual(validerDureeLibre('4'), { ok: true, erreur: null, mois: 4 })
  })
  test('accepte aussi un nombre', () => {
    assert.equal(validerDureeLibre(4).mois, 4)
  })
  test('vide, refusé', () => {
    assert.equal(validerDureeLibre('').ok, false)
  })
  test('du texte, refusé', () => {
    assert.equal(validerDureeLibre('quatre').ok, false)
  })
  test('0 mois, refusé', () => {
    assert.equal(validerDureeLibre('0').ok, false)
  })
  test('61 mois, refusé et le message cite les bornes', () => {
    const r = validerDureeLibre('61')
    assert.equal(r.ok, false)
    assert.ok(r.erreur.includes('1'))
    assert.ok(r.erreur.includes('60'))
  })
  test('60 mois pile, accepté', () => {
    assert.equal(validerDureeLibre('60').ok, true)
  })
})

describe('écran Contrats : compteurs et progression', () => {
  const jour = '2026-10-03'
  const enCours = { type: 'CDD', date_debut: '2026-07-01', date_fin: '2026-12-31' }
  const bientot = { type: 'CDD', date_debut: '2026-07-01', date_fin: '2026-10-20' }
  const fini = { type: 'Stage', date_debut: '2026-03-01', date_fin: '2026-09-01' }
  const rompu = { type: 'CDD', date_debut: '2026-03-01', date_fin: '2026-12-01', cloture_le: '2026-08-01' }
  const cdi = { type: 'CDI', date_debut: '2025-01-01', date_fin: null }
  const aVenir = { type: 'CDD', date_debut: '2026-11-01', date_fin: '2027-01-31' }

  test('expire bientôt : seulement un contrat en cours à moins de 30 jours de sa fin', () => {
    assert.equal(expireBientot(bientot, jour), 17)
    assert.equal(expireBientot(enCours, jour), null)
    assert.equal(expireBientot(cdi, jour), null)
    assert.equal(expireBientot(rompu, jour), null)
    assert.equal(expireBientot({ ...bientot, date_fin: jour }, jour), 0)
  })

  test('filtres : un contrat à venir compte « en cours », un rompu « expiré »', () => {
    assert.equal(correspondFiltreContrat('en_cours', aVenir, jour), true)
    assert.equal(correspondFiltreContrat('expires', rompu, jour), true)
    assert.equal(correspondFiltreContrat('sans', null, jour), true)
    assert.equal(correspondFiltreContrat('en_cours', null, jour), false)
  })

  test('compteurs', () => {
    const lignes = [enCours, bientot, fini, rompu, cdi, aVenir, null].map(contrat => ({ contrat }))
    assert.deepEqual(compterContrats(lignes, jour), { tous: 7, bientot: 1, en_cours: 4, expires: 2, sans: 1 })
  })

  test('progression : CDI sans barre, bornée entre 0 et 100, rupture = fin', () => {
    assert.equal(progressionContrat(cdi, jour), null)
    assert.equal(progressionContrat(aVenir, jour), 0)
    assert.equal(progressionContrat(fini, jour), 100)
    assert.equal(progressionContrat(rompu, jour), 100)
    assert.equal(progressionContrat({ date_debut: '2026-10-01', date_fin: '2026-10-05' }, jour), 50)
  })
})

describe('résumé des contrats (jauge et accueil)', () => {
  const jour = '2026-10-03'
  const travailleurs = [
    { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' },
    { id: 'parti', statut: 'archive' }, { id: 'inactif', actif: false },
  ]
  const contrats = [
    { travailleur_id: 'a', type: 'CDI', date_debut: '2025-01-01', date_fin: null },
    { travailleur_id: 'b', type: 'CDD', date_debut: '2026-07-01', date_fin: '2026-10-07' },
    // c : terminé, mais la suite est déjà enregistrée → en règle
    { travailleur_id: 'c', type: 'Stage', date_debut: '2026-04-01', date_fin: '2026-09-30' },
    { travailleur_id: 'c', type: 'CDD', date_debut: '2026-10-10', date_fin: '2027-01-09' },
    // d : terminé sans suite → à renouveler
    { travailleur_id: 'd', type: 'CDD', date_debut: '2026-03-01', date_fin: '2026-09-01' },
    // e : aucun contrat
    { travailleur_id: 'parti', type: 'CDD', date_debut: '2026-03-01', date_fin: '2026-09-01' },
  ]

  test('compte uniquement les actifs, et une suite prévue vaut « sous contrat »', () => {
    assert.deepEqual(resumeContrats(travailleurs, contrats, jour), {
      total: 5, sousContrat: 3, pct: 60, bientot: 1, plusProche: 4, sans: 1, aRenouveler: 1,
    })
  })

  test('aucun travailleur → 0 %, sans diviser par zéro', () => {
    assert.equal(resumeContrats([], [], jour).pct, 0)
  })
})
