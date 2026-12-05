import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

let salairesPayes
let resteNonDetaille
try {
  ({ salairesPayes, resteNonDetaille } = await import('./depensesVerification.js'))
} catch {
  // Premier passage TDD : le module n'existe pas encore.
}

describe('Salaires dans l’onglet Dépenses de Vérification', () => {
  test('garde seulement les présences payées, du plus gros au plus petit', () => {
    const presences = [
      { travailleur_nom: 'A', paye: 3000 },
      { travailleur_nom: 'B', paye: 0 },
      { travailleur_nom: 'C', paye: 5000 },
      { travailleur_nom: 'D', paye: null },
      { travailleur_nom: 'E', paye: '3500' },
    ]
    const { lignes, total } = salairesPayes(presences)
    assert.deepEqual(lignes.map(l => l.travailleur_nom), ['C', 'E', 'A'])
    assert.equal(total, 11500)
  })

  test('aucune présence : liste vide, total 0', () => {
    assert.deepEqual(salairesPayes(undefined), { lignes: [], total: 0 })
  })

  test('Maroc 03/12 : avec les salaires, tout le montant est détaillé', () => {
    // 41 400 dépenses caissiers + 230 000 fournisseurs + 29 500 salaires
    assert.equal(resteNonDetaille('300900', 41400 + 230000 + 29500), 0)
  })

  test('sans les salaires, il reste 29 500 non détaillés', () => {
    assert.equal(resteNonDetaille(300900, 271400), 29500)
  })
})
