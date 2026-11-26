// Tests de lib/photosFacture.js — plusieurs photos par facture gérant.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_PHOTOS_FACTURE, ajouterPhotoSaisie, colonnesPhotos, photosDeLigne, photosDeSaisie, retirerPhotoSaisie,
} from './photosFacture.js'

const A = 'https://x.supabase.co/storage/v1/object/public/photos/a.jpg'
const B = 'https://x.supabase.co/storage/v1/object/public/photos/b.jpg'
const C = 'pending-photo://c'

describe('photosDeSaisie', () => {
  test('ancien brouillon avec une seule photoUri', () => {
    assert.deepEqual(photosDeSaisie({ photoUri: A }), [A])
  })
  test('la liste prime sur photoUri', () => {
    assert.deepEqual(photosDeSaisie({ photos: [A, B], photoUri: A }), [A, B])
  })
  test('saisie vide ou absente', () => {
    assert.deepEqual(photosDeSaisie(undefined), [])
    assert.deepEqual(photosDeSaisie({ photos: [], photoUri: null }), [])
  })
})

describe('ajouterPhotoSaisie', () => {
  test('ajoute à la suite et garde la première dans photoUri', () => {
    const r = ajouterPhotoSaisie({ photoUri: A }, B)
    assert.deepEqual(r, { photos: [A, B], photoUri: A })
  })
  test('ne dépasse jamais le maximum', () => {
    const pleine = { photos: Array.from({ length: MAX_PHOTOS_FACTURE }, (_, i) => `${A}?${i}`) }
    assert.equal(ajouterPhotoSaisie(pleine, B).photos.length, MAX_PHOTOS_FACTURE)
    assert.ok(!ajouterPhotoSaisie(pleine, B).photos.includes(B))
  })
  test('ne modifie pas la saisie reçue', () => {
    const saisie = { photos: [A] }
    ajouterPhotoSaisie(saisie, B)
    assert.deepEqual(saisie, { photos: [A] })
  })
  test('ignore une URL vide et un doublon', () => {
    assert.deepEqual(ajouterPhotoSaisie({ photos: [A] }, null).photos, [A])
    assert.deepEqual(ajouterPhotoSaisie({ photos: [A] }, A).photos, [A])
  })
})

describe('retirerPhotoSaisie', () => {
  test('retirer la première remonte la suivante dans photoUri', () => {
    assert.deepEqual(retirerPhotoSaisie({ photos: [A, B] }, 0), { photos: [B], photoUri: B })
  })
  test('retirer la dernière vide photoUri (photo requise à nouveau)', () => {
    assert.deepEqual(retirerPhotoSaisie({ photoUri: A }, 0), { photos: [], photoUri: null })
  })
})

describe('colonnesPhotos', () => {
  test('photo_url = première, photos_urls = toutes', () => {
    assert.deepEqual(colonnesPhotos({ photos: [A, C] }), { photo_url: A, photos_urls: [A, C] })
  })
  test('aucune photo : deux null', () => {
    assert.deepEqual(colonnesPhotos({}), { photo_url: null, photos_urls: null })
  })
})

describe('photosDeLigne', () => {
  test('ligne en base avec la liste', () => {
    assert.deepEqual(photosDeLigne({ photo_url: A, photos_urls: [A, B] }), [A, B])
  })
  test('ancienne ligne avec photo_url seule', () => {
    assert.deepEqual(photosDeLigne({ photo_url: A, photos_urls: null }), [A])
  })
  test('ligne reconstruite depuis un brouillon', () => {
    assert.deepEqual(photosDeLigne({ photos: [A, B], photoUri: A }), [A, B])
  })
  test('rien', () => {
    assert.deepEqual(photosDeLigne(null), [])
  })
})
