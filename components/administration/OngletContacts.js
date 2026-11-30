// Administration : contacts des administrations (CNPS, impôts, mairie,
// bailleurs, cabinet comptable…). Toucher le numéro appelle, l'e-mail écrit.
import { useEffect, useMemo, useState } from 'react'
import { Alert, Linking, Text, TouchableOpacity, View } from 'react-native'

import { Bouton, Champ, Feuille, Recherche, Vide } from '../ui/EcranModerne'
import { enregistrerContact, supprimerContact } from '../../lib/administrationDb'

const CHAMPS = [
  { cle: 'organisme', label: 'Organisme (CNPS, impôts, mairie, bailleur…)' },
  { cle: 'nom', label: 'Nom' },
  { cle: 'fonction', label: 'Fonction' },
  { cle: 'telephone', label: 'Téléphone', clavier: 'phone-pad' },
  { cle: 'email', label: 'E-mail', clavier: 'email-address' },
  { cle: 'adresse', label: 'Adresse' },
  { cle: 'note', label: 'Note', multiline: true },
]

export default function OngletContacts({ donnees, user, apres, styles, colors, accent }) {
  const [ouvert, setOuvert] = useState(null)
  const [recherche, setRecherche] = useState('')
  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return donnees.contacts.filter(c => !q || CHAMPS.some(f => String(c[f.cle] || '').toLowerCase().includes(q)))
  }, [donnees.contacts, recherche])

  return (
    <>
      <Bouton styles={styles} grand variante="plein" couleur={accent} label="➕ Nouveau contact" onPress={() => setOuvert({})} />
      {donnees.contacts.length > 6 && <View style={{ marginHorizontal: -14 }}><Recherche value={recherche} onChange={setRecherche} placeholder="Rechercher un contact" styles={styles} colors={colors} /></View>}
      <View style={{ height: 12 }} />
      {!liste.length && <Vide icone="📇" texte="Aucun contact" sous="CNPS, impôts, mairie, bailleurs, cabinet comptable…" styles={styles} />}
      {liste.map(c => (
        <TouchableOpacity key={c.id} style={styles.carte} activeOpacity={0.8} onPress={() => setOuvert(c)} accessibilityRole="button">
          <Text style={styles.carteTitre}>{c.organisme}</Text>
          <Text style={styles.carteSous}>{[c.nom, c.fonction].filter(Boolean).join(' · ') || 'Sans nom'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
            {c.telephone ? (
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${c.telephone.replace(/\s+/g, '')}`).catch(() => {})} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: accent, fontWeight: '700' }}>📞 {c.telephone}</Text>
              </TouchableOpacity>
            ) : null}
            {c.email ? (
              <TouchableOpacity onPress={() => Linking.openURL(`mailto:${c.email}`).catch(() => {})} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: accent, fontWeight: '700' }}>✉️ {c.email}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </TouchableOpacity>
      ))}
      <FeuilleContact contact={ouvert} user={user} onFermer={() => setOuvert(null)} apres={apres} styles={styles} colors={colors} accent={accent} />
    </>
  )
}

function FeuilleContact({ contact, user, onFermer, apres, styles, colors, accent }) {
  const [form, setForm] = useState({})
  const [occupe, setOccupe] = useState(false)
  useEffect(() => { if (contact) setForm(Object.fromEntries(CHAMPS.map(c => [c.cle, contact[c.cle] || '']))) }, [contact])
  if (!contact) return null

  async function enregistrer() {
    const ligne = Object.fromEntries(CHAMPS.map(c => [c.cle, String(form[c.cle] || '').trim() || null]))
    if (!ligne.organisme) { Alert.alert('Contact', 'Indiquez l\'organisme (CNPS, impôts, mairie…).'); return }
    setOccupe(true)
    try {
      await enregistrerContact(ligne, contact.id || null, user)
      await apres()
      onFermer()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  function supprimer() {
    Alert.alert('Supprimer ce contact ?', contact.organisme, [
      { text: 'Garder', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: async () => {
        try { await supprimerContact(contact, user); await apres(); onFermer() } catch (e) { Alert.alert('Suppression impossible', e?.message || 'Réessayez.') }
      } },
    ])
  }

  return (
    <Feuille visible styles={styles} onFermer={onFermer} titre={contact.id ? contact.organisme : 'Nouveau contact'}>
      {CHAMPS.map(c => (
        <View key={c.cle}>
          <Text style={styles.label}>{c.label}</Text>
          <Champ styles={styles} colors={colors} value={form[c.cle] || ''} multiline={!!c.multiline} keyboardType={c.clavier || 'default'}
            autoCapitalize={c.cle === 'email' ? 'none' : 'sentences'} onChangeText={v => setForm(f => ({ ...f, [c.cle]: v }))} />
        </View>
      ))}
      <View style={{ gap: 10 }}>
        <Bouton styles={styles} grand variante="plein" couleur={accent} disabled={occupe} label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={enregistrer} />
        {contact.id && <Bouton styles={styles} couleur="#B91C1C" variante="contour" disabled={occupe} label="Supprimer ce contact" onPress={supprimer} />}
      </View>
    </Feuille>
  )
}
