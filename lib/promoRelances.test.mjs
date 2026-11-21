// Tests de lib/promoRelances.js — relance des codes promo cartes colis.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { jourCourt, listesRelance, masquerCode, messageRelance, numeroMasque, versRelance } from './promoRelances.js'

const maintenant = new Date('2026-12-14T10:00:00Z')
const lots = {
  'pos-pal:lot1': { valide_au: '2026-12-17T23:59:59.999Z', pourcentage: 20, annule_le: null },
  'pos-pal:lot-annule': { valide_au: '2026-12-17T23:59:59.999Z', pourcentage: 20, annule_le: '2026-12-01T00:00:00Z' },
  'pos-pal:lot-fini': { valide_au: '2026-12-10T23:59:59.999Z', pourcentage: 20, annule_le: null },
}
const corr = { 'pos-pal': 'st-pal' }
const code = {
  id: 'c1', restaurant_id: 'pos-pal', lot_id: 'lot1', code: 'PAM-7K3QX', statut: 'DISPONIBLE',
  telephone: '+2250708123421', active_le: '2026-11-21T09:00:00Z', consentement_relance: true,
}

describe('import des codes à relancer', () => {
  test('un code gardé avec consentement devient une relance, code masqué', () => {
    assert.deepEqual(versRelance(code, lots, corr, maintenant), {
      pos_code_id: 'c1', restaurant_id: 'st-pal', numero: '+2250708123421', code_masque: 'PAM-•••QX',
      pourcentage: 20, active_le: '2026-11-21T09:00:00Z', valide_au: '2026-12-17T23:59:59.999Z',
    })
  })

  test('un code réservé (commande en cours) se relance encore', () => {
    assert.ok(versRelance({ ...code, statut: 'RESERVE' }, lots, corr, maintenant))
  })

  test('rien ne se relance sans numéro, sans consentement, utilisé, annulé ou hors du groupe', () => {
    assert.equal(versRelance({ ...code, telephone: null, active_le: null }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, consentement_relance: false }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, statut: 'UTILISE' }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, statut: 'ANNULE' }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, lot_id: 'lot-annule' }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, lot_id: 'lot-fini' }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, lot_id: 'inconnu' }, lots, corr, maintenant), null)
    assert.equal(versRelance({ ...code, restaurant_id: 'pos-autre' }, lots, corr, maintenant), null)
  })

  test('le code et le numéro ne s’affichent que masqués', () => {
    assert.equal(masquerCode('PAM-7K3QX'), 'PAM-•••QX')
    assert.equal(masquerCode(''), '•••')
    assert.equal(numeroMasque('+2250708123421'), '07 08 •• •• 21')
    assert.equal(numeroMasque('123'), '•• •• •• ••')
  })
})

describe('onglet Promo −20 %', () => {
  const r = (id, valide_au, active_le = '2026-11-21T09:00:00Z', restaurant_id = 'st-pal') =>
    ({ id, restaurant_id, numero: '+2250708123421', pourcentage: 20, valide_au, active_le })

  test('« Expire dans 3 j » ne garde que les fins proches ; les deux listes sont triées par fin', () => {
    const { bientot, tous } = listesRelance([
      r('loin', '2026-12-30T23:59:59Z'),
      r('proche', '2026-12-17T23:59:59Z'),
      r('limite', '2026-12-17T10:00:00Z'),
    ], maintenant)
    assert.deepEqual(bientot.map(x => x.id), ['limite', 'proche'])
    assert.deepEqual(tous.map(x => x.id), ['limite', 'proche', 'loin'])
  })

  test('le message nomme le restaurant et la date quand ils sont communs', () => {
    const nom = id => ({ 'st-pal': 'Chez Samer Palmeraie', 'st-ang': 'Chez Samer Angré' })[id]
    assert.equal(jourCourt('2026-12-18T23:59:59Z'), 'ven. 18/12')
    assert.equal(
      messageRelance([r('a', '2026-12-18T23:59:59Z'), r('b', '2026-12-18T20:00:00Z')], nom),
      'Bonjour ! Ton −20 % chez Chez Samer Palmeraie expire ven. 18/12. Donne simplement ton numéro à ta prochaine commande.',
    )
    assert.equal(
      messageRelance([r('a', '2026-12-18T23:59:59Z'), r('b', '2026-12-20T23:59:59Z', undefined, 'st-ang')], nom),
      'Bonjour ! Ton −20 % expire bientôt. Donne simplement ton numéro à ta prochaine commande.',
    )
  })
})
