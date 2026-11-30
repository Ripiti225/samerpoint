// Administration : salariés de l'administration (RH, comptable, vérificateurs,
// chauffeur…). Travailleurs de l'Équipe SANS restaurant : pas de pointage, mois
// entier payé moins les absences non payées, employeur choisi par personne.
// Leur état de salaire est la carte « Administration » de Salaires du mois ;
// leur dû ne pèse que sur le Résultat du groupe.
import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native'

import ChampDate from '../ChampDate'
import { Bouton, Champ, Feuille, Puces, Vide } from '../ui/EcranModerne'
import { SOCIETES, nomSociete } from '../../lib/administration'
import { chargerSalariesAdministration, enregistrerSalarie } from '../../lib/administrationDb'
import { salariesIncomplets, validerSalarie } from '../../lib/paieAdministration'

const CONTRATS = ['CDI', 'CDD', 'Stage']
const F = v => `${Math.round(Number(v) || 0).toLocaleString('fr-FR')} F`

export default function OngletSalaries({ user, styles, colors, accent }) {
  const [etat, setEtat] = useState(null)   // { salaries, migration }
  const [erreur, setErreur] = useState('')
  const [ouvert, setOuvert] = useState(null)

  const charger = useCallback(async () => {
    setErreur('')
    try { setEtat(await chargerSalariesAdministration()) } catch (e) { setErreur(e.message); setEtat({ salaries: [], migration: false }) }
  }, [])
  useEffect(() => { charger() }, [charger])

  if (!etat) return <ActivityIndicator color={accent} style={{ marginTop: 30 }} />
  if (etat.migration) {
    return <Vide icone="🛠️" texte="Pas encore installé" sous="Il faut passer supabase_salaries_administration.sql dans Supabase." styles={styles} />
  }
  const incomplets = new Set(salariesIncomplets(etat.salaries).map(t => t.id))
  const total = etat.salaries.reduce((s, t) => s + (Number(t.salaire_mensuel) || 0), 0)

  return (
    <>
      <Text style={[styles.carteSous, { marginBottom: 12 }]}>
        Ils font partie de l'Équipe mais d'aucun restaurant : pas de pointage, le mois entier est payé moins les absences non payées. Leur paie se prépare dans Salaires du mois (carte « Administration ») et ne compte que dans le Résultat du groupe.
      </Text>
      {erreur ? <Text style={[styles.carteSous, { color: '#B91C1C', marginBottom: 8 }]}>{erreur}</Text> : null}
      <Bouton styles={styles} grand variante="plein" couleur={accent} label="➕ Nouveau salarié de l'administration" onPress={() => setOuvert({})} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Bouton styles={styles} flex couleur={accent} label="👥 Fiches dans l'Équipe" onPress={() => router.push({ pathname: '/equipe', params: { restaurant_id: 'administration' } })} />
        <Bouton styles={styles} flex couleur={accent} label="💰 Salaires du mois" onPress={() => router.push('/salaires')} />
      </View>
      <Text style={[styles.resultat, { marginTop: 14 }]}>{etat.salaries.length} salarié{etat.salaries.length > 1 ? 's' : ''} · {F(total)} par mois</Text>
      {!etat.salaries.length && <Vide icone="🧑‍💼" texte="Aucun salarié de l'administration" styles={styles} />}
      {etat.salaries.map(t => (
        <TouchableOpacity key={t.id} style={styles.carte} activeOpacity={0.8} onPress={() => setOuvert(t)} accessibilityRole="button">
          <View style={styles.carteTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.carteTitre}>{t.nom}</Text>
              <Text style={styles.carteSous}>{[t.poste, t.type_contrat, t.employeur_marque ? nomSociete(t.employeur_marque) : null].filter(Boolean).join(' · ')}</Text>
            </View>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{F(t.salaire_mensuel)}</Text>
          </View>
          {incomplets.has(t.id) && <Text style={[styles.carteSous, { color: '#C2410C', marginTop: 6 }]}>À compléter : salaire mensuel ou société employeur.</Text>}
        </TouchableOpacity>
      ))}
      <FeuilleSalarie salarie={ouvert} user={user} onFermer={() => setOuvert(null)} apres={charger} styles={styles} colors={colors} accent={accent} />
    </>
  )
}

function FeuilleSalarie({ salarie, user, onFermer, apres, styles, colors, accent }) {
  const [form, setForm] = useState(null)
  const [occupe, setOccupe] = useState(false)
  useEffect(() => {
    if (!salarie) { setForm(null); return }
    setForm({
      nom: salarie.nom || '', poste: salarie.poste || '', type_contrat: salarie.type_contrat || 'CDI', contact: salarie.contact || '',
      date_embauche: salarie.date_embauche || '', employeur_marque: salarie.employeur_marque || null,
      salaire_mensuel: salarie.salaire_mensuel ? String(salarie.salaire_mensuel) : '',
    })
  }, [salarie])
  if (!salarie || !form) return null
  const champ = (cle, label, { chiffres = false, ...props } = {}) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Champ styles={styles} colors={colors} value={form[cle]} onChangeText={v => setForm(f => ({ ...f, [cle]: chiffres ? v.replace(/[^\d]/g, '') : v }))} {...props} />
    </View>
  )

  async function enregistrer() {
    const { ligne, erreurs } = validerSalarie(form)
    if (erreurs.length) { Alert.alert('Salarié', erreurs.join('\n')); return }
    setOccupe(true)
    try {
      await enregistrerSalarie(ligne, salarie.id || null, user)
      await apres()
      onFermer()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  return (
    <Feuille visible styles={styles} onFermer={onFermer} titre={salarie.id ? salarie.nom : 'Nouveau salarié de l\'administration'}
      sous={salarie.id ? 'Identité, pièces, fiche paie et archivage : dans sa fiche de l\'Équipe.' : 'Il apparaîtra dans l\'Équipe, filtre « Administration ».'}>
      {champ('nom', 'Nom complet', { placeholder: 'Nom et prénoms', editable: !salarie.id })}
      {champ('poste', 'Poste', { placeholder: 'RH, comptable, vérificateur, chauffeur…' })}
      <Text style={styles.label}>Contrat</Text>
      <Puces styles={styles} actif={form.type_contrat} onChoisir={v => setForm(f => ({ ...f, type_contrat: v }))} elements={CONTRATS.map(c => ({ cle: c, label: c }))} />
      <Text style={styles.label}>Société employeur (bulletins)</Text>
      <Puces styles={styles} actif={form.employeur_marque} onChoisir={v => setForm(f => ({ ...f, employeur_marque: v }))}
        elements={SOCIETES.map(s => ({ cle: s.marque, label: s.nom }))} />
      {champ('salaire_mensuel', 'Salaire mensuel (F)', { keyboardType: 'number-pad', chiffres: true, placeholder: 'Ex : 250000' })}
      <ChampDate label="Date d'embauche" valeur={form.date_embauche} onChange={v => setForm(f => ({ ...f, date_embauche: v }))} effacable couleur={accent} styleLabel={styles.label} />
      {champ('contact', 'Téléphone', { keyboardType: 'phone-pad' })}
      <Bouton styles={styles} grand variante="plein" couleur={accent} disabled={occupe} label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={enregistrer} />
    </Feuille>
  )
}
