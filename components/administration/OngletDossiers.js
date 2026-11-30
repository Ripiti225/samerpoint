// Administration : liste des dossiers d'un type (documents, contrats,
// partenaires, véhicules, contrôles, groupe). Les plus urgents d'abord :
// expirés, puis bientôt (≤ 30 jours), puis les autres ; terminés à la fin.
import { useMemo, useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'

import FeuilleDossier from './FeuilleDossier'
import { Bouton, Recherche, Vide } from '../ui/EcranModerne'
import {
  TYPES, datesSurveillees, enCours, etatDate, etatElement, formatDate, libelleDelai, joursEntre, nomSociete,
} from '../../lib/administration'

const COULEURS_ETAT = { expire: '#B91C1C', bientot: '#C2410C', ok: '#047857' }
const LIBELLES_ETAT = { expire: 'Expiré', bientot: 'Bientôt', ok: 'À jour' }
const RANG = { expire: 0, bientot: 1, ok: 2, null: 3 }

export default function OngletDossiers({ type, donnees, aujourdhui, user, apres, styles, colors, accent }) {
  const def = TYPES[type]
  const [ouvert, setOuvert] = useState(null)   // élément, ou {} pour un nouveau
  const [recherche, setRecherche] = useState('')
  const nomResto = id => String(donnees.restaurants.find(r => r.id === id)?.nom || '').trim()

  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return donnees.elements
      .filter(e => e.type === type)
      .filter(e => !q || [e.titre, e.organisme, e.numero, e.details?.immatriculation].some(v => String(v || '').toLowerCase().includes(q)))
      .map(e => ({ e, etat: etatElement(e, aujourdhui) }))
      .sort((a, b) => Number(!enCours(a.e)) - Number(!enCours(b.e)) || RANG[a.etat] - RANG[b.etat] || String(a.e.titre).localeCompare(String(b.e.titre), 'fr'))
  }, [donnees.elements, type, recherche, aujourdhui])

  return (
    <>
      <Text style={[styles.carteSous, { marginBottom: 10 }]}>{def.aide}</Text>
      <Bouton styles={styles} grand variante="plein" couleur={accent} label={`➕ ${def.nouveau}`} onPress={() => setOuvert({})} />
      {liste.length > 6 && <View style={{ marginHorizontal: -14 }}><Recherche value={recherche} onChange={setRecherche} placeholder="Rechercher" styles={styles} colors={colors} /></View>}
      <View style={{ height: 12 }} />
      {!liste.length && <Vide icone="🗂️" texte="Rien pour l'instant" sous="Ajoutez le premier avec le bouton ci-dessus." styles={styles} />}
      {liste.map(({ e, etat }) => (
        <CarteDossier key={e.id} e={e} etat={etat} aujourdhui={aujourdhui} nomResto={nomResto} onPress={() => setOuvert(e)} styles={styles} />
      ))}
      <FeuilleDossier visible={!!ouvert} type={type} element={ouvert?.id ? ouvert : null} restaurants={donnees.restaurants} user={user}
        onFermer={() => setOuvert(null)} apres={apres} styles={styles} colors={colors} accent={accent} />
    </>
  )
}

function CarteDossier({ e, etat, aujourdhui, nomResto, onPress, styles }) {
  const def = TYPES[e.type]
  const dates = datesSurveillees(e)
  const sous = [
    e.organisme, e.numero, e.details?.immatriculation, e.marque ? nomSociete(e.marque) : null, e.restaurant_id ? nomResto(e.restaurant_id) : null,
    e.montant ? `${Number(e.montant).toLocaleString('fr-FR')} F` : null,
  ].filter(Boolean).join(' · ')
  const termine = !enCours(e)
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={[styles.carte, termine && { opacity: 0.6 }]}
      accessibilityRole="button" accessibilityLabel={`${e.titre}${etat ? `, ${LIBELLES_ETAT[etat]}` : ''}`}>
      <View style={styles.carteTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.carteTitre}>{e.titre}</Text>
          {sous ? <Text style={styles.carteSous}>{sous}</Text> : null}
        </View>
        {etat && !termine && (
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, backgroundColor: `${COULEURS_ETAT[etat]}22` }}>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: COULEURS_ETAT[etat] }}>{LIBELLES_ETAT[etat]}</Text>
          </View>
        )}
        {termine && <Text style={styles.carteSous}>{e.statut === 'clos' ? 'Clos' : 'Terminé'}</Text>}
      </View>
      {!termine && dates.map(d => {
        const etatD = etatDate(d.date, aujourdhui)
        return (
          <Text key={d.champ} style={[styles.carteSous, { color: COULEURS_ETAT[etatD], marginTop: 4 }]}>
            {def.labels[d.champ.replace('details.', '')] || d.libelle} : {formatDate(d.date)} ({libelleDelai(joursEntre(aujourdhui, d.date))})
          </Text>
        )
      })}
      {e.fichiers?.length ? <Text style={[styles.carteSous, { marginTop: 4 }]}>📎 {e.fichiers.length} pièce{e.fichiers.length > 1 ? 's' : ''} jointe{e.fichiers.length > 1 ? 's' : ''}</Text> : null}
    </TouchableOpacity>
  )
}
