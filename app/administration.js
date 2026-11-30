// ──────────────────────────────────────────────────────────────────────────────
// Administration — espace du manager seul : identité des sociétés, déclarations,
// documents officiels, contrats et abonnements, partenaires, véhicules,
// contrôles et litiges, documents du groupe, contacts des administrations.
// Conception : docs/superpowers/specs/2026-11-29-administration-design.md
// ──────────────────────────────────────────────────────────────────────────────
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, SafeAreaView, ScrollView, View } from 'react-native'

import OngletAVenir, { rappelsEcran } from '../components/administration/OngletAVenir'
import OngletContacts from '../components/administration/OngletContacts'
import OngletDeclarations from '../components/administration/OngletDeclarations'
import OngletDossiers from '../components/administration/OngletDossiers'
import OngletSalaries from '../components/administration/OngletSalaries'
import OngletSocietes from '../components/administration/OngletSocietes'
import { Bouton, EnTete, Puces, Vide, useEcranModerne } from '../components/ui/EcranModerne'
import { useApp } from '../context/AppContext'
import { ORDRE_TYPES, TYPES, peutVoirAdministration } from '../lib/administration'
import { chargerAdministration } from '../lib/administrationDb'
import { aujourdhuiISO } from '../lib/contrats'

const ONGLETS_FIXES = [
  { cle: 'a_venir', label: '⏰ À venir' },
  { cle: 'societes', label: '🏢 Sociétés' },
  { cle: 'declarations', label: '🗓️ Déclarations' },
]

export default function AdministrationScreen() {
  const { userId, userNom, roleActif } = useApp() ?? {}
  const user = useMemo(() => ({ userId: userId || null, userNom: userNom || null }), [userId, userNom])
  const { styles, colors, accent } = useEcranModerne('sarcelle')
  const params = useLocalSearchParams()
  const [onglet, setOnglet] = useState(typeof params.onglet === 'string' ? params.onglet : 'a_venir')
  const [donnees, setDonnees] = useState(null)
  const [erreur, setErreur] = useState('')
  const autorise = peutVoirAdministration(roleActif)
  const aujourdhui = aujourdhuiISO()

  const charger = useCallback(async () => {
    setErreur('')
    try {
      setDonnees(await chargerAdministration())
    } catch (e) {
      setErreur(e.message)
    }
  }, [])

  useEffect(() => { if (autorise) charger() }, [autorise, charger])

  const retour = () => (router.canGoBack() ? router.back() : router.replace('/accueil'))

  if (!autorise) {
    return (
      <SafeAreaView style={styles.container}>
        <EnTete titre="Administration" onRetour={retour} styles={styles} />
        <Vide icone="🔒" texte="Cet espace est réservé au manager." styles={styles} />
      </SafeAreaView>
    )
  }

  const nbUrgents = donnees && !donnees.migration ? rappelsEcran(donnees, aujourdhui).filter(r => r.delai <= 7).length : 0
  const onglets = [
    ...ONGLETS_FIXES.map(o => (o.cle === 'a_venir' && nbUrgents ? { ...o, label: `${o.label} (${nbUrgents})` } : o)),
    ...ORDRE_TYPES.map(t => ({ cle: t, label: TYPES[t].onglet })),
    { cle: 'contacts', label: '📇 Contacts' },
    { cle: 'salaries', label: '🧑‍💼 Salariés' },
  ]
  const props = { donnees, aujourdhui, user, apres: charger, styles, colors, accent }

  return (
    <SafeAreaView style={styles.container}>
      <EnTete titre="Administration" sous="Sociétés, documents, déclarations, contacts" onRetour={retour} styles={styles} />
      <Puces ligne styles={styles} actif={onglet} onChoisir={setOnglet} elements={onglets} />
      {!donnees && !erreur ? (
        <View style={styles.loadingBox}><ActivityIndicator size="large" color={accent} /></View>
      ) : (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {erreur ? (
            <>
              <Vide icone="⚠️" texte="L'Administration n'a pas pu être chargée." sous={erreur} styles={styles} />
              <Bouton styles={styles} couleur={accent} label="Réessayer" onPress={charger} />
            </>
          ) : donnees.migration ? (
            <Vide icone="🛠️" texte="Espace pas encore installé" sous="Il faut passer supabase_administration.sql dans Supabase." styles={styles} />
          ) : (
            <>
              {onglet === 'a_venir' && <OngletAVenir {...props} onOuvrir={setOnglet} />}
              {onglet === 'societes' && <OngletSocietes {...props} />}
              {onglet === 'declarations' && <OngletDeclarations {...props} />}
              {TYPES[onglet] && <OngletDossiers key={onglet} type={onglet} {...props} />}
              {onglet === 'contacts' && <OngletContacts {...props} />}
              {onglet === 'salaries' && <OngletSalaries {...props} />}
            </>
          )}
          <View style={{ height: 60 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  )
}
