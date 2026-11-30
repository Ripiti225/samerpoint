// Tests de lib/salairesTravailleurs.js — salaires payés travailleur par travailleur.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  basculerSelection, cibleDu, etatLignes, lireMontantTape, proposerLignes, resumeDetail, toutCocher, validerSaisie, verifierSelection,
} from './salairesTravailleurs.js'

const lignes = [
  { id: 'l1', nom: 'Konan', montant: 120000 },
  { id: 'l2', nom: 'Adjoua', montant: 90000 },
  { id: 'l3', nom: 'Yao', montant: 4000 },
]

test('cibleDu : dû moins la retenue sur litiges, jamais négatif', () => {
  assert.equal(cibleDu({ montant_du: 214000 }), 214000)
  assert.equal(cibleDu({ montant_du: 214000, retenue_litiges: 14000 }), 200000)
  assert.equal(cibleDu({ montant_du: 1000, retenue_litiges: 5000 }), 0)
})

test('lireMontantTape : espaces et lettres ignorés, vide = null', () => {
  assert.equal(lireMontantTape('120 000 F'), 120000)
  assert.equal(lireMontantTape(''), null)
  assert.equal(lireMontantTape('abc'), null)
})

test('etatLignes : payé, partiel, attente ; tri par nom ; entrée intacte', () => {
  const allocs = [{ ligne_id: 'l1', montant: 120000 }, { ligne_id: 'l2', montant: 50000 }]
  const copie = JSON.parse(JSON.stringify(lignes))
  const e = etatLignes(lignes, allocs)
  assert.deepEqual(e.map(l => [l.nom, l.statut, l.reste]), [['Adjoua', 'partiel', 40000], ['Konan', 'paye', 0], ['Yao', 'attente', 4000]])
  assert.deepEqual(lignes, copie)
})

test('resumeDetail : écart, non réparti, en attente', () => {
  const r = resumeDetail({
    du: { montant_du: 214000 },
    lignes,
    allocations: [{ ligne_id: 'l1', montant: 120000 }],
    paiements: [{ montant: 200000 }],
  })
  assert.equal(r.cible, 214000)
  assert.equal(r.totalLignes, 214000)
  assert.equal(r.ecart, 0)
  assert.equal(r.nonReparti, 80000)
  assert.equal(r.enAttente, 2)
  assert.equal(r.payes, 1)
  assert.equal(r.resteTravailleurs, 94000)
})

test('proposerLignes : actifs seulement, montant du mois précédent sinon vide', () => {
  const p = proposerLignes({
    travailleurs: [{ id: 't2', nom: 'Zadi', poste: 'Cuisinier' }, { id: 't1', nom: 'Aka' }, { id: 't3', nom: 'Parti', statut: 'archive' }],
    precedentes: [{ travailleur_id: 't1', montant: 75000 }, { travailleur_id: 't3', montant: 1 }],
  })
  assert.deepEqual(p.map(l => [l.nom, l.montant]), [['Aka', '75000'], ['Zadi', '']])
  assert.equal(p[1].poste, 'Cuisinier')
})

test('validerSaisie : lignes vides écartées, total et écart', () => {
  const v = validerSaisie({ cible: 200000, lignes: [{ nom: 'A', travailleur_id: 'a', montant: '120 000' }, { nom: 'B', travailleur_id: 'b', montant: '' }, { nom: 'C', travailleur_id: 'c', montant: '90000' }] })
  assert.deepEqual(v.erreurs, [])
  assert.equal(v.lignes.length, 2)
  assert.equal(v.total, 210000)
  assert.equal(v.ecart, 10000)
})

test('validerSaisie : doublon, déjà payé plus que le nouveau montant, rien saisi', () => {
  const v = validerSaisie({
    cible: 0,
    lignes: [{ id: 'l1', nom: 'A', travailleur_id: 'a', montant: '50000' }, { nom: 'A bis', travailleur_id: 'a', montant: '1000' }],
    payesParLigne: { l1: 60000 },
  })
  assert.equal(v.erreurs.length, 1)
  assert.match(v.erreurs[0], /déjà reçu 60 000 F/)
  const vide = validerSaisie({ cible: 0, lignes: [{ nom: 'A', montant: '' }] })
  assert.deepEqual(vide.erreurs, ['Indiquez le montant d\'au moins un travailleur.'])
  const doublon = validerSaisie({ cible: 0, lignes: [{ nom: 'A', travailleur_id: 'a', montant: '1' }, { nom: 'A', travailleur_id: 'a', montant: '2' }] })
  assert.deepEqual(doublon.erreurs, ['A apparaît deux fois.'])
})

test('verifierSelection : montant partiel accepté, trop élevé refusé, plafond du dû', () => {
  const e = etatLignes(lignes, [{ ligne_id: 'l2', montant: 50000 }])
  const ok = verifierSelection({ l1: '50 000', l2: '40000' }, e, 200000)
  assert.deepEqual(ok.erreurs, [])
  assert.equal(ok.total, 90000)
  assert.deepEqual(ok.parts, [{ ligne_id: 'l2', montant: 40000 }, { ligne_id: 'l1', montant: 50000 }])
  const trop = verifierSelection({ l2: '41000' }, e, 200000)
  assert.match(trop.erreurs[0], /Adjoua : il ne lui reste que 40 000 F/)
  const plafond = verifierSelection({ l1: '120000' }, e, 100000)
  assert.match(plafond.erreurs[0], /ne reste que 100 000 F/)
  assert.deepEqual(verifierSelection({}, e, 1).erreurs, ['Cochez au moins un travailleur.'])
  assert.deepEqual(verifierSelection({ l1: '' }, e, 1).erreurs, ['Montant manquant pour Konan.'])
})

test('toutCocher / basculerSelection : reste entier, sans modifier la sélection', () => {
  const e = etatLignes(lignes, [{ ligne_id: 'l1', montant: 120000 }])
  assert.deepEqual(toutCocher(e), { l2: '90000', l3: '4000' })
  const s = { l2: '90000' }
  const s2 = basculerSelection(s, e.find(l => l.id === 'l3'))
  assert.deepEqual(s2, { l2: '90000', l3: '4000' })
  assert.deepEqual(s, { l2: '90000' })
  assert.deepEqual(basculerSelection(s2, e.find(l => l.id === 'l2')), { l3: '4000' })
})
