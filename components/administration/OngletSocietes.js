// Administration : identité de chaque société (RCCM, NCC, n° CNPS…). Les
// champs vivent dans employeurs_paie : ce sont aussi les en-têtes des bulletins.
import { useEffect, useState } from 'react'
import { Alert, Text, TouchableOpacity, View } from 'react-native'

import ChampDate from '../ChampDate'
import { Bouton, Champ, Feuille } from '../ui/EcranModerne'
import { CHAMPS_SOCIETE, SOCIETES, formatDate } from '../../lib/administration'
import { enregistrerSociete } from '../../lib/administrationDb'

const CHAMPS_RESUME = ['rccm', 'numero_contribuable', 'numero_cnps', 'regime_fiscal']

export default function OngletSocietes({ donnees, user, apres, styles, colors, accent }) {
  const [ouverte, setOuverte] = useState(null)
  const parMarque = Object.fromEntries((donnees.societes || []).map(s => [s.marque, s]))
  return (
    <>
      <Text style={[styles.carteSous, { marginBottom: 12 }]}>
        Identité légale de chaque société. Ces informations servent aussi d'en-tête aux bulletins de paie.
      </Text>
      {SOCIETES.map(s => {
        const fiche = parMarque[s.marque] || {}
        const manquants = CHAMPS_RESUME.filter(c => !fiche[c])
        return (
          <TouchableOpacity key={s.marque} style={styles.carte} activeOpacity={0.8} onPress={() => setOuverte(s)}
            accessibilityRole="button" accessibilityLabel={`Société ${s.nom}`}>
            <View style={styles.carteTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.carteTitre}>🏢 {fiche.raison_sociale || s.nom}</Text>
                <Text style={styles.carteSous}>
                  {[fiche.forme_juridique, fiche.rccm && `RCCM ${fiche.rccm}`, fiche.numero_contribuable && `NCC ${fiche.numero_contribuable}`, fiche.numero_cnps && `CNPS ${fiche.numero_cnps}`].filter(Boolean).join(' · ') || 'Fiche à remplir'}
                </Text>
              </View>
              <Text style={{ color: accent, fontWeight: '800' }}>Ouvrir ›</Text>
            </View>
            {manquants.length > 0 && (
              <Text style={[styles.carteSous, { color: '#C2410C', marginTop: 6 }]}>
                Manque : {manquants.map(c => CHAMPS_SOCIETE.find(x => x.cle === c).label).join(', ')}
              </Text>
            )}
          </TouchableOpacity>
        )
      })}
      <FeuilleSociete societe={ouverte} fiche={ouverte ? parMarque[ouverte.marque] || {} : null} user={user}
        onFermer={() => setOuverte(null)} apres={apres} styles={styles} colors={colors} accent={accent} />
    </>
  )
}

function FeuilleSociete({ societe, fiche, user, onFermer, apres, styles, colors, accent }) {
  const [form, setForm] = useState({})
  const [occupe, setOccupe] = useState(false)
  useEffect(() => {
    if (!fiche) return
    setForm(Object.fromEntries(CHAMPS_SOCIETE.map(c => [c.cle, fiche[c.cle] == null ? '' : String(fiche[c.cle])])))
  }, [fiche])

  if (!societe) return null

  async function enregistrer() {
    const champs = {}
    for (const c of CHAMPS_SOCIETE) {
      const v = String(form[c.cle] ?? '').trim()
      champs[c.cle] = v === '' ? null : c.montant ? parseInt(v.replace(/[^\d]/g, ''), 10) || null : v
    }
    setOccupe(true)
    try {
      await enregistrerSociete(societe.marque, champs, user)
      await apres()
      onFermer()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  return (
    <Feuille visible styles={styles} onFermer={onFermer} titre={societe.nom}
      sous={fiche?.updated_at ? `Modifiée le ${formatDate(String(fiche.updated_at).slice(0, 10))}` : 'Identité légale'}>
      {CHAMPS_SOCIETE.map(c => (c.date
        ? <ChampDate key={c.cle} label={c.label} valeur={form[c.cle] || ''} onChange={v => setForm(f => ({ ...f, [c.cle]: v }))} effacable couleur={accent} styleLabel={styles.label} />
        : (
          <View key={c.cle}>
            <Text style={styles.label}>{c.label}</Text>
            <Champ styles={styles} colors={colors} value={form[c.cle] || ''} multiline={!!c.multiline}
              keyboardType={c.montant ? 'number-pad' : c.cle === 'email' ? 'email-address' : c.cle === 'telephone' ? 'phone-pad' : 'default'}
              autoCapitalize={c.cle === 'email' ? 'none' : 'sentences'}
              onChangeText={v => setForm(f => ({ ...f, [c.cle]: v }))} />
          </View>
        )))}
      <Bouton styles={styles} grand variante="plein" couleur={accent} disabled={occupe} label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={enregistrer} />
    </Feuille>
  )
}
