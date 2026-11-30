// Tests de lib/rupturesStock.js — durée, regroupement, textes du bandeau.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  filtrerRestaurant, heuresDepuis, libelleDepuis, regrouperParRestaurant, sousTitreBandeau, titreBandeau, voitBandeauRuptures,
} from './rupturesStock.js'

const MAINTENANT = new Date('2026-11-29T20:00:00Z')
const restos = [{ id: 'p', nom: 'Samer Palmeraie' }, { id: 'k', nom: 'Al Kayan KMS ' }, { id: 'o', nom: 'Samer Oasis ' }, { id: 'y', nom: 'Al Kayan Yop' }]
const rupture = (restaurant_id, produit_id, depuis) => ({ restaurant_id, produit_id, produit_nom: produit_id, depuis })

test('heuresDepuis : arrondi vers le bas, jamais négatif, date illisible = 0', () => {
  assert.equal(heuresDepuis('2026-11-27T19:30:00Z', MAINTENANT), 48)
  assert.equal(heuresDepuis('2026-11-30T00:00:00Z', MAINTENANT), 0)
  assert.equal(heuresDepuis('n importe quoi', MAINTENANT), 0)
})

test('libelleDepuis : heures sous 3 jours, puis jours', () => {
  assert.equal(libelleDepuis('2026-11-27T12:00:00Z', MAINTENANT), 'depuis 56 h')
  assert.equal(libelleDepuis('2026-11-26T20:00:00Z', MAINTENANT), 'depuis 3 jours')
  assert.equal(libelleDepuis('2026-11-02T16:40:00Z', MAINTENANT), 'depuis 27 jours')
})

test('regrouperParRestaurant : ordre alphabétique, plus ancien d\'abord, ne modifie pas l\'entrée', () => {
  const entree = [rupture('p', 'a8', '2026-11-20T00:00:00Z'), rupture('k', 'a2', '2026-11-17T00:00:00Z'), rupture('p', 'b5', '2026-11-06T00:00:00Z')]
  const copie = JSON.parse(JSON.stringify(entree))
  const g = regrouperParRestaurant(entree, restos)
  assert.deepEqual(g.map(x => x.restaurant.id), ['k', 'p'])
  assert.deepEqual(g[1].produits.map(x => x.produit_id), ['b5', 'a8'])
  assert.deepEqual(entree, copie)
})

test('regrouperParRestaurant : restaurant inconnu gardé, lignes incomplètes ignorées', () => {
  const g = regrouperParRestaurant([rupture('z', 'a1', '2026-11-01T00:00:00Z'), { restaurant_id: 'p' }, null], restos)
  assert.equal(g.length, 1)
  assert.equal(g[0].restaurant.nom, 'Restaurant')
})

test('filtrerRestaurant : tous sans filtre, un seul sinon', () => {
  const r = [rupture('p', 'a', 'x'), rupture('k', 'b', 'x')]
  assert.equal(filtrerRestaurant(r, null).length, 2)
  assert.deepEqual(filtrerRestaurant(r, 'k').map(x => x.produit_id), ['b'])
})

test('titreBandeau : rien sans rupture, singulier et pluriel', () => {
  assert.equal(titreBandeau([]), null)
  assert.equal(titreBandeau([rupture('p', 'a', 'x')]), '📦 1 produit à 0 depuis plus de 48 h')
  assert.equal(titreBandeau([rupture('p', 'a', 'x'), rupture('p', 'b', 'x')]), '📦 2 produits à 0 depuis plus de 48 h')
})

test('sousTitreBandeau : les plus touchés d\'abord, trois au plus', () => {
  const r = [
    rupture('p', 'a', 'x'), rupture('p', 'b', 'x'), rupture('p', 'c', 'x'),
    rupture('k', 'a', 'x'), rupture('k', 'b', 'x'),
    rupture('o', 'a', 'x'), rupture('y', 'a', 'x'),
  ]
  assert.equal(sousTitreBandeau(r, restos), 'Samer Palmeraie (3), Al Kayan KMS (2), Al Kayan Yop (1) et 1 autre')
  assert.equal(sousTitreBandeau([], restos), '')
})

test('voitBandeauRuptures : manager, direction, RH seulement', () => {
  assert.equal(voitBandeauRuptures('manager'), true)
  assert.equal(voitBandeauRuptures('rh'), true)
  assert.equal(voitBandeauRuptures('directeur'), true)
  assert.equal(voitBandeauRuptures('gerant'), false)
  assert.equal(voitBandeauRuptures('caissier'), false)
})
