// node lib/sanctions.test.mjs
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  SANCTIONS, champsSanction, joursMiseAPied, libelleSanction, miseAPiedDuJour, nbJoursMiseAPied, verifierSanction,
} from './sanctions.js'

describe('SANCTIONS', () => {
  test('six choix dans l’ordre', () => {
    assert.deepEqual(SANCTIONS.map(s => s.cle), ['aucune', 'avertissement', 'blame', 'mise_a_pied', 'licenciement', 'autre'])
  })
})

describe('nbJoursMiseAPied', () => {
  test('bornes incluses', () => {
    assert.equal(nbJoursMiseAPied('2026-12-05', '2026-12-07'), 3)
    assert.equal(nbJoursMiseAPied('2026-12-05', '2026-12-05'), 1)
    assert.equal(nbJoursMiseAPied('2026-11-29', '2026-12-02'), 4)
  })
  test('date manquante : 0', () => {
    assert.equal(nbJoursMiseAPied('', '2026-12-05'), 0)
  })
})

describe('verifierSanction', () => {
  test('aucun choix : refusé', () => {
    assert.deepEqual(verifierSanction({}), { ok: false, erreur: 'Choisis la sanction.' })
  })
  test('aucune, avertissement, blâme, licenciement : acceptés tels quels', () => {
    for (const sanction of ['aucune', 'avertissement', 'blame', 'licenciement']) {
      assert.deepEqual(verifierSanction({ sanction }), { ok: true, erreur: null })
    }
  })
  test('sanction inconnue : refusée', () => {
    assert.equal(verifierSanction({ sanction: 'amende' }).ok, false)
  })
  test('autre sans texte : refusé', () => {
    assert.deepEqual(verifierSanction({ sanction: 'autre', autre: '  ' }), { ok: false, erreur: 'Écris la sanction décidée.' })
    assert.equal(verifierSanction({ sanction: 'autre', autre: 'Changement de poste' }).ok, true)
  })
  test('mise à pied : dates obligatoires, dans l’ordre, 8 jours au plus', () => {
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-05' }),
      { ok: false, erreur: 'Indique les dates de la mise à pied.' })
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-07', fin: '2026-12-05' }),
      { ok: false, erreur: 'Le dernier jour doit être après le premier.' })
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-01', fin: '2026-12-09' }),
      { ok: false, erreur: 'Une mise à pied dure 8 jours au plus.' })
    assert.equal(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-01', fin: '2026-12-08' }).ok, true)
  })
})

describe('champsSanction', () => {
  const ctx = { userNom: 'Awa RH', maintenant: '2026-12-04T10:00:00.000Z' }
  test('mise à pied : dates gardées, autre vidé', () => {
    assert.deepEqual(champsSanction({ sanction: 'mise_a_pied', debut: '2026-12-05', fin: '2026-12-07', autre: 'x' }, ctx), {
      sanction: 'mise_a_pied', sanction_autre: null, mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07',
      sanction_par_nom: 'Awa RH', sanction_at: '2026-12-04T10:00:00.000Z',
    })
  })
  test('avertissement : pas de dates même si saisies', () => {
    const c = champsSanction({ sanction: 'avertissement', debut: '2026-12-05', fin: '2026-12-07' }, ctx)
    assert.equal(c.mise_a_pied_debut, null)
    assert.equal(c.mise_a_pied_fin, null)
  })
  test('autre : texte nettoyé', () => {
    assert.equal(champsSanction({ sanction: 'autre', autre: '  Changement de poste ' }, ctx).sanction_autre, 'Changement de poste')
  })
})

describe('libelleSanction', () => {
  test('libellés', () => {
    assert.equal(libelleSanction({ sanction: null }), null)
    assert.equal(libelleSanction({ sanction: 'aucune' }), 'Aucune sanction')
    assert.equal(libelleSanction({ sanction: 'blame' }), 'Blâme')
    assert.equal(libelleSanction({ sanction: 'autre', sanction_autre: 'Changement de poste' }), 'Changement de poste')
    assert.equal(libelleSanction({ sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' }),
      'Mise à pied du 05/12 au 07/12 (3 j)')
    assert.equal(libelleSanction({ sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-05' }),
      'Mise à pied le 05/12 (1 j)')
  })
})

describe('joursMiseAPied', () => {
  const sanctions = [
    { travailleur_id: 't1', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-11-29', mise_a_pied_fin: '2026-12-02' },
    { travailleur_id: 't2', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-10', mise_a_pied_fin: '2026-12-10' },
    { travailleur_id: 't1', sanction: 'avertissement', mise_a_pied_debut: null, mise_a_pied_fin: null },
  ]
  test('mise à pied à cheval : coupée au mois', () => {
    assert.deepEqual([...joursMiseAPied(sanctions, 't1', '2026-12-01')], ['2026-12-01', '2026-12-02'])
    assert.deepEqual([...joursMiseAPied(sanctions, 't1', '2026-11-01')], ['2026-11-29', '2026-11-30'])
  })
  test('autre travailleur, autre sanction, liste vide', () => {
    assert.deepEqual([...joursMiseAPied(sanctions, 't3', '2026-12-01')], [])
    assert.deepEqual([...joursMiseAPied(null, 't1', '2026-12-01')], [])
  })
})

describe('miseAPiedDuJour', () => {
  const s = { travailleur_id: 't1', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' }
  test('dans la période, bornes comprises', () => {
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-05'), s)
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-07'), s)
  })
  test('hors période ou autre travailleur : null', () => {
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-08'), null)
    assert.equal(miseAPiedDuJour([s], 't2', '2026-12-06'), null)
  })
})
