// Administration : ajout / modification d'un dossier (document, contrat,
// partenaire, véhicule, contrôle, document du groupe). Les champs dépendent du
// type (lib/administration.js, TYPES).
import { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'

import ChampDate from '../ChampDate'
import Fichiers from './Fichiers'
import { Bouton, Champ, Feuille, Puces } from '../ui/EcranModerne'
import { PERIODICITES, SOCIETES, TYPES, estChampDate, validerElement, valeurChamp } from '../../lib/administration'
import { enregistrerElement, supprimerElement } from '../../lib/administrationDb'

const STATUTS = {
  actif: 'En cours', termine: 'Terminé',
  ouvert: 'Ouvert', clos: 'Clos',
}

function formDepuis(element, type) {
  if (element) return { ...element, details: { ...(element.details || {}) }, montant: element.montant == null ? '' : String(element.montant), fichiers: element.fichiers || [] }
  return { type, titre: '', marque: null, restaurant_id: null, details: {}, fichiers: [], note: '', statut: TYPES[type]?.statuts?.[0] || 'actif' }
}

export default function FeuilleDossier({ visible, type, element, restaurants, user, onFermer, apres, styles, colors, accent }) {
  const def = TYPES[type]
  const [form, setForm] = useState(() => formDepuis(element, type))
  const [occupe, setOccupe] = useState(false)

  useEffect(() => { if (visible) setForm(formDepuis(element, type)) }, [visible, element?.id, type]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!def) return null

  const changer = (champ, v) => setForm(f => (champ.startsWith('details.')
    ? { ...f, details: { ...f.details, [champ.slice(8)]: v } }
    : { ...f, [champ]: v }))
  const label = champ => def.labels[champ.replace('details.', '')] || champ

  async function enregistrer() {
    const { ligne, erreurs } = validerElement(form, type)
    if (erreurs.length) { Alert.alert('Dossier incomplet', erreurs.join('\n')); return }
    setOccupe(true)
    try {
      await enregistrerElement(ligne, element?.id || null, user)
      await apres()
      onFermer()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  function supprimer() {
    Alert.alert('Supprimer ce dossier ?', `« ${element.titre} » et ses pièces jointes seront retirés de l'Administration.`, [
      { text: 'Garder', style: 'cancel' },
      {
        text: 'Supprimer', style: 'destructive', onPress: async () => {
          try { await supprimerElement(element, user); await apres(); onFermer() } catch (e) { Alert.alert('Suppression impossible', e?.message || 'Réessayez.') }
        },
      },
    ])
  }

  const statuts = def.statuts || ['actif', 'termine']

  return (
    <Feuille visible={visible} styles={styles} onFermer={onFermer} titre={element ? element.titre : def.nouveau} sous={def.aide}>
      <Text style={styles.label}>{def.labels.titre}</Text>
      <Champ styles={styles} colors={colors} value={form.titre} onChangeText={v => changer('titre', v)} placeholder="Nom du dossier" />

      <Text style={styles.label}>Société</Text>
      <Puces styles={styles} actif={form.marque || ''} onChoisir={v => changer('marque', v || null)}
        elements={[...SOCIETES.map(s => ({ cle: s.marque, label: s.nom })), { cle: '', label: 'Tout le groupe' }]} />

      {restaurants.length > 0 && (
        <>
          <Text style={styles.label}>Restaurant (facultatif)</Text>
          <Puces styles={styles} petit actif={form.restaurant_id || ''} onChoisir={v => changer('restaurant_id', v || null)}
            elements={[{ cle: '', label: 'Aucun' }, ...restaurants.map(r => ({ cle: r.id, label: String(r.nom).trim() }))]} />
        </>
      )}

      {def.champs.map(champ => {
        const valeur = valeurChamp(form, champ)
        if (champ === 'periodicite') {
          return (
            <View key={champ}>
              <Text style={styles.label}>Fréquence</Text>
              <Puces styles={styles} petit actif={valeur || ''} onChoisir={v => changer(champ, v || null)}
                elements={[{ cle: '', label: 'Non précisée' }, ...PERIODICITES.map(p => ({ cle: p.valeur, label: p.label }))]} />
            </View>
          )
        }
        if (estChampDate(type, champ)) {
          return <ChampDate key={champ} label={label(champ)} valeur={valeur || ''} onChange={v => changer(champ, v || null)} effacable couleur={accent} styleLabel={styles.label} />
        }
        const nombre = champ === 'montant' || champ === 'details.commission'
        const long = champ === 'details.suite'
        return (
          <View key={champ}>
            <Text style={styles.label}>{label(champ)}</Text>
            <Champ styles={styles} colors={colors} value={valeur == null ? '' : String(valeur)} multiline={long}
              keyboardType={nombre ? 'number-pad' : 'default'}
              onChangeText={v => changer(champ, nombre ? v.replace(champ === 'montant' ? /[^\d]/g : /[^\d.,]/g, '') : v)} />
          </View>
        )
      })}

      <Text style={styles.label}>État</Text>
      <Puces styles={styles} petit actif={form.statut} onChoisir={v => changer('statut', v)} elements={statuts.map(s => ({ cle: s, label: STATUTS[s] }))} />

      <Text style={styles.label}>Note</Text>
      <Champ styles={styles} colors={colors} multiline value={form.note || ''} onChangeText={v => changer('note', v)} placeholder="Facultatif" />

      <Fichiers fichiers={form.fichiers} onChange={f => changer('fichiers', f)} styles={styles} colors={colors} accent={accent} />

      <View style={{ gap: 10 }}>
        <Bouton styles={styles} grand variante="plein" couleur={accent} disabled={occupe} label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={enregistrer} />
        {element && <Bouton styles={styles} couleur="#B91C1C" variante="contour" disabled={occupe} label="Supprimer ce dossier" onPress={supprimer} />}
      </View>
    </Feuille>
  )
}
