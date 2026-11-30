// Administration : calendrier des déclarations (CNPS, ITS, TVA, DISA…).
// En haut, ce qui est à faire (en retard ou dans les 45 jours), société par
// société : toucher « Samer » coche la déclaration faite pour cette société.
// En bas, la liste des déclarations, modifiables (dates pré-remplies à
// confirmer par le comptable).
import { useEffect, useMemo, useState } from 'react'
import { Alert, Switch, Text, TouchableOpacity, View } from 'react-native'

import { Bouton, Champ, Feuille, Puces, Vide } from '../ui/EcranModerne'
import { SOCIETES, declarationsASuivre, formatDate, libelleDelai, libellePeriode, nomSociete } from '../../lib/administration'
import { annulerFaite, enregistrerEcheance, marquerFaite, supprimerEcheance } from '../../lib/administrationDb'

const PERIODICITES = [
  { cle: 'mensuel', label: 'Chaque mois' },
  { cle: 'trimestriel', label: 'Chaque trimestre' },
  { cle: 'annuel', label: 'Chaque année' },
]
const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

function regle(e) {
  if (e.periodicite === 'annuel') return `Chaque année avant le ${e.jour} ${NOMS_MOIS[(Number(e.mois) || 1) - 1]}`
  if (e.periodicite === 'trimestriel') return `Avant le ${e.jour} du mois qui suit chaque trimestre`
  return `Avant le ${e.jour} du mois suivant`
}

export default function OngletDeclarations({ donnees, aujourdhui, user, apres, styles, colors, accent }) {
  const [ouverte, setOuverte] = useState(null)
  const [occupe, setOccupe] = useState(null)
  const aSuivre = useMemo(
    () => declarationsASuivre({ echeances: donnees.echeances, faites: donnees.faites, aujourdhui, horizon: 45 }),
    [donnees.echeances, donnees.faites, aujourdhui],
  )

  async function basculer(x, marque) {
    const cle = `${x.echeance.id}|${x.periode}|${marque}`
    const faite = donnees.faites.find(f => f.echeance_id === x.echeance.id && f.periode === x.periode && f.marque === marque)
    setOccupe(cle)
    try {
      if (faite) await annulerFaite(faite, x.echeance, user)
      else await marquerFaite({ echeance: x.echeance, periode: x.periode, marque }, user)
      await apres()
    } catch (e) {
      Alert.alert('Déclaration', e?.message || 'Réessayez.')
    } finally {
      setOccupe(null)
    }
  }

  return (
    <>
      <Text style={[styles.carteSous, { marginBottom: 12 }]}>
        Touchez une société quand sa déclaration est faite. Les dates pré-remplies sont les dates habituelles en Côte d'Ivoire : faites-les confirmer par le comptable.
      </Text>
      {!aSuivre.length && <Vide icone="✅" texte="Rien à déclarer dans les 45 jours" styles={styles} />}
      {aSuivre.map(x => {
        const retard = x.delai < 0
        const couleur = retard ? '#B91C1C' : x.delai <= 7 ? '#C2410C' : colors.textMuted
        return (
          <View key={`${x.echeance.id}-${x.periode}`} style={[styles.carte, retard && { borderColor: '#B91C1C66', borderWidth: 1.5 }]}>
            <Text style={styles.carteTitre}>{x.echeance.titre}</Text>
            <Text style={styles.carteSous}>{libellePeriode(x.periode)} · {x.echeance.organisme || ''}</Text>
            <Text style={[styles.carteSous, { color: couleur, fontWeight: '700', marginTop: 4 }]}>
              Avant le {formatDate(x.date)} ({libelleDelai(x.delai)}){x.echeance.a_confirmer ? ' · date à confirmer' : ''}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {[...x.marquesFaites, ...x.marquesAFaire].sort().map(m => {
                const fait = x.marquesFaites.includes(m)
                const cle = `${x.echeance.id}|${x.periode}|${m}`
                return (
                  <TouchableOpacity key={m} disabled={!!occupe} onPress={() => basculer(x, m)}
                    accessibilityRole="checkbox" accessibilityState={{ checked: fait }} accessibilityLabel={`${nomSociete(m)} : ${fait ? 'faite' : 'à faire'}`}
                    style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center', borderWidth: 1.5,
                      borderColor: fait ? '#047857' : colors.borderLight, backgroundColor: fait ? '#04785718' : colors.surface, opacity: occupe === cle ? 0.5 : 1 }}>
                    <Text style={{ fontWeight: '800', color: fait ? '#047857' : colors.textSecondary }}>{fait ? '✓' : '○'} {nomSociete(m)}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          </View>
        )
      })}

      <Text style={[styles.resultat, { marginTop: 14 }]}>Toutes les déclarations</Text>
      {donnees.echeances.map(e => (
        <TouchableOpacity key={e.id} style={[styles.carte, e.actif === false && { opacity: 0.55 }]} activeOpacity={0.8} onPress={() => setOuverte(e)} accessibilityRole="button">
          <Text style={styles.carteTitre}>{e.titre}</Text>
          <Text style={styles.carteSous}>{regle(e)} · {(e.marques || []).map(nomSociete).join(', ')}{e.actif === false ? ' · désactivée' : ''}</Text>
          {e.a_confirmer ? <Text style={[styles.carteSous, { color: '#C2410C' }]}>Date à confirmer par le comptable</Text> : null}
          {e.note ? <Text style={styles.carteSous}>{e.note}</Text> : null}
        </TouchableOpacity>
      ))}
      <Bouton styles={styles} couleur={accent} label="➕ Ajouter une déclaration" onPress={() => setOuverte({})} />
      <FeuilleEcheance echeance={ouverte} user={user} onFermer={() => setOuverte(null)} apres={apres} styles={styles} colors={colors} accent={accent} />
    </>
  )
}

function FeuilleEcheance({ echeance, user, onFermer, apres, styles, colors, accent }) {
  const [form, setForm] = useState(null)
  const [occupe, setOccupe] = useState(false)
  useEffect(() => {
    if (!echeance) { setForm(null); return }
    setForm({
      titre: echeance.titre || '', organisme: echeance.organisme || '', periodicite: echeance.periodicite || 'mensuel',
      jour: echeance.jour ? String(echeance.jour) : '15', mois: echeance.mois ? Number(echeance.mois) : 1,
      marques: echeance.marques || ['samer', 'alkayan'], a_confirmer: echeance.id ? !!echeance.a_confirmer : false,
      actif: echeance.actif !== false, note: echeance.note || '',
    })
  }, [echeance])
  if (!echeance || !form) return null

  const basculerMarque = m => setForm(f => ({ ...f, marques: f.marques.includes(m) ? f.marques.filter(x => x !== m) : [...f.marques, m] }))

  async function enregistrer() {
    const jour = parseInt(form.jour, 10)
    if (!form.titre.trim()) { Alert.alert('Déclaration', 'Donnez un nom à la déclaration.'); return }
    if (!(jour >= 1 && jour <= 31)) { Alert.alert('Déclaration', 'Le jour limite doit être entre 1 et 31.'); return }
    if (!form.marques.length) { Alert.alert('Déclaration', 'Choisissez au moins une société.'); return }
    setOccupe(true)
    try {
      await enregistrerEcheance({
        titre: form.titre.trim(), organisme: form.organisme.trim() || null, periodicite: form.periodicite, jour,
        mois: form.periodicite === 'annuel' ? form.mois : null, marques: form.marques, a_confirmer: form.a_confirmer,
        actif: form.actif, note: form.note.trim() || null,
      }, echeance.id || null, user)
      await apres()
      onFermer()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  function supprimer() {
    Alert.alert('Supprimer cette déclaration ?', 'Son historique (déclarations cochées) part avec elle. Pour l\'arrêter sans rien perdre, désactivez-la plutôt.', [
      { text: 'Garder', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: async () => {
        try { await supprimerEcheance(echeance, user); await apres(); onFermer() } catch (e) { Alert.alert('Suppression impossible', e?.message || 'Réessayez.') }
      } },
    ])
  }

  const ligneSwitch = (label, cle) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, minHeight: 44 }}>
      <Text style={{ color: colors.text, fontSize: 14, flex: 1 }}>{label}</Text>
      <Switch value={form[cle]} onValueChange={v => setForm(f => ({ ...f, [cle]: v }))} trackColor={{ false: colors.border, true: accent }} thumbColor="#fff" />
    </View>
  )

  return (
    <Feuille visible styles={styles} onFermer={onFermer} titre={echeance.id ? echeance.titre : 'Nouvelle déclaration'}>
      <Text style={styles.label}>Déclaration</Text>
      <Champ styles={styles} colors={colors} value={form.titre} onChangeText={v => setForm(f => ({ ...f, titre: v }))} placeholder="Ex : CNPS" />
      <Text style={styles.label}>Organisme</Text>
      <Champ styles={styles} colors={colors} value={form.organisme} onChangeText={v => setForm(f => ({ ...f, organisme: v }))} placeholder="Ex : CNPS, Impôts (DGI)" />
      <Text style={styles.label}>Fréquence</Text>
      <Puces styles={styles} actif={form.periodicite} onChoisir={v => setForm(f => ({ ...f, periodicite: v }))} elements={PERIODICITES} />
      <Text style={styles.label}>Jour limite (1 à 31)</Text>
      <Champ styles={styles} colors={colors} value={form.jour} keyboardType="number-pad" onChangeText={v => setForm(f => ({ ...f, jour: v.replace(/[^\d]/g, '').slice(0, 2) }))} />
      {form.periodicite === 'annuel' && (
        <>
          <Text style={styles.label}>Mois limite</Text>
          <Puces styles={styles} petit actif={form.mois} onChoisir={v => setForm(f => ({ ...f, mois: v }))} elements={NOMS_MOIS.map((n, i) => ({ cle: i + 1, label: n }))} />
        </>
      )}
      <Text style={styles.label}>Sociétés concernées</Text>
      <View style={styles.pucesWrap}>
        {SOCIETES.map(s => {
          const sel = form.marques.includes(s.marque)
          return (
            <TouchableOpacity key={s.marque} onPress={() => basculerMarque(s.marque)} style={[styles.puce, sel && styles.puceActive]}
              accessibilityRole="checkbox" accessibilityState={{ checked: sel }}>
              <Text style={[styles.puceTxt, sel && styles.puceTxtActive]}>{s.nom}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
      {ligneSwitch('Date à confirmer par le comptable', 'a_confirmer')}
      {ligneSwitch('Active (rappels et calendrier)', 'actif')}
      <Text style={styles.label}>Note</Text>
      <Champ styles={styles} colors={colors} multiline value={form.note} onChangeText={v => setForm(f => ({ ...f, note: v }))} placeholder="Facultatif" />
      <View style={{ gap: 10 }}>
        <Bouton styles={styles} grand variante="plein" couleur={accent} disabled={occupe} label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={enregistrer} />
        {echeance.id && <Bouton styles={styles} couleur="#B91C1C" variante="contour" disabled={occupe} label="Supprimer" onPress={supprimer} />}
      </View>
    </Feuille>
  )
}
