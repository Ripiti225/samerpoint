// ──────────────────────────────────────────────────────────────────────────────
// Générer un contrat (RH) — ou corriger un contrat refusé par le travailleur.
//
// Ordre de raisonnement : quel contrat, pour combien de temps, quels montants,
// puis ce qui manque sur la fiche. Le bouton reste grisé tant que le modèle ne
// peut pas être rempli entièrement : un contrat avec des trous ne part pas.
//
// Parcours (règle de l'utilisateur, 29/11/2026) : Stage 1 an depuis l'embauche,
// puis CDD 2 ans, puis CDI. Le type est proposé selon l'ancienneté et reste
// modifiable. On ne génère QUE le contrat en cours : sa signature vaut pour tout
// le parcours, les périodes passées ne sont ni créées ni signées. Il retient
// son numéro (« 2e contrat CDD »), affiché dans les listes, pas dans le texte.
// Stage et CDD : dates calculées (lib/contrats.js → contratDuParcours), le
// dernier contrat coupé à la limite du type. CDI : date de début choisie.
// La fin découle toujours de la durée (veille du même jour, n mois plus tard).
// ──────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native'

import ApercuContrat from './ApercuContrat'
import ChampDate from '../ChampDate'
import { debutParDefaut } from '../FormulaireContrat'
import { Bouton, Champ, Feuille, Info, Libelle, Puces, teinte, useEcranModerne } from '../ui/EcranModerne'
import { baremePour, differeDuBareme, montantsDepuisBareme } from '../../lib/baremes'
import {
  DUREES_MOIS, TYPES_CONTRAT, aujourdhuiISO, calculerDateFin, contratDuParcours, formatFR, ordinalFR,
  validerDureeLibre,
} from '../../lib/contrats'
import {
  completerFiche, corrigerContratRefuse, enregistrerBareme, genererContrats, marqueDuResto,
} from '../../lib/contratsSignesDb'
import { contratDejaTermine, typeContratPropose } from '../../lib/miseAJourFiches'
import { champsManquantsContrat, donneesDepuisFiche, marqueContrat } from '../../lib/modelesContrat'
import { CIVILITES, SITUATIONS_FAMILLE } from '../../lib/recrutement'

const LIBELLE_DUREE = { 1: '1 mois', 2: '2 mois', 3: '3 mois', 6: '6 mois', 12: '1 an' }

// Champs de la fiche que le contrat lit, avec leur libellé dans
// champsManquantsContrat (lib/modelesContrat.js).
const CHAMPS_FICHE = [
  { cle: 'civilite', libelle: 'Civilité', choix: CIVILITES.map(c => ({ cle: c, label: c === 'M.' ? 'Monsieur' : 'Madame' })) },
  { cle: 'nom_famille', libelle: 'Nom', placeholder: 'Ex. GBADIE' },
  { cle: 'prenoms', libelle: 'Prénoms', placeholder: 'Ex. Gogre Tanguy' },
  { cle: 'date_naissance', libelle: 'Date de naissance', date: true },
  { cle: 'lieu_naissance', libelle: 'Lieu de naissance', placeholder: 'Ex. Yopougon' },
  { cle: 'nationalite', libelle: 'Nationalité', placeholder: 'Ex. Ivoirienne' },
  { cle: 'situation_famille', libelle: 'Situation de famille', choix: SITUATIONS_FAMILLE.map(s => ({ cle: s, label: s })), facultatif: true },
  { cle: 'cni_numero', libelle: "Pièce d'identité", placeholder: 'N° CNI, ex. CI007879705' },
  { cle: 'nni_numero', libelle: "Pièce d'identité", placeholder: 'NNI (facultatif si CNI)', secondaire: true },
  { cle: 'lieu_residence', libelle: 'Lieu de résidence', placeholder: 'Ex. Yopougon' },
  { cle: 'contact', libelle: 'Téléphone', placeholder: 'Ex. 01 01 35 48 69' },
  { cle: 'poste', libelle: 'Poste', placeholder: 'Ex. Caissier' },
  { cle: 'date_embauche', libelle: 'Date de début', date: true, titre: "Date d'embauche" },
]

// Pour les fiches d'avant (un seul champ `nom`) : « GBADIE Gogre Tanguy » →
// nom GBADIE, prénoms Gogre Tanguy. Une proposition, que la RH vérifie.
function decouperNom(nom) {
  const mots = String(nom || '').trim().split(/\s+/).filter(Boolean)
  return { nom_famille: mots[0] || '', prenoms: mots.slice(1).join(' ') }
}

function demander(titre, message, oui, non) {
  return new Promise(resolve => Alert.alert(titre, message, [
    { text: non, style: 'cancel', onPress: () => resolve(false) },
    { text: oui, onPress: () => resolve(true) },
  ]))
}

export default function FormulaireGeneration({
  visible, travailleur, contratsExistants, contratRefuse = null, demandeId = null, baremes, ctx, onFermer, onGenere,
}) {
  const { styles, colors, accent, principale } = useEcranModerne('orange')
  const [type, setType] = useState('CDD')
  const [duree, setDuree] = useState(3)
  const [dureeLibre, setDureeLibre] = useState('')
  const [dateDebut, setDateDebut] = useState('')
  const [montants, setMontants] = useState({})
  const [fiche, setFiche] = useState({})          // champs de la fiche modifiés ici
  const [ouverts, setOuverts] = useState([])      // champs de fiche affichés
  const [apercu, setApercu] = useState(false)
  const [envoi, setEnvoi] = useState(false)

  const marque = marqueDuResto(travailleur?.restaurants)
  const modele = marqueContrat(marque)
  const trav = { ...(travailleur || {}), ...fiche }

  // Ouverture : type et dates du contrat refusé, sinon CDD par défaut.
  useEffect(() => {
    if (!visible || !travailleur) return
    const d = contratRefuse?.donnees
    const t = contratRefuse?.type || typeContratPropose(travailleur)
    setType(t)
    const mois = d?.duree_mois || 3
    setDuree(DUREES_MOIS.includes(mois) ? mois : 'autre')
    setDureeLibre(DUREES_MOIS.includes(mois) ? '' : String(mois))
    setDateDebut(d?.date_debut || debutCDI(travailleur))
    setMontants(d ? { ...d } : montantsDepuisBareme(baremePour(baremes, travailleur.poste, t), t))
    // Fiche d'avant : proposer nom / prénoms découpés depuis `nom`.
    const proposition = !travailleur.nom_famille && !travailleur.prenoms ? decouperNom(travailleur.nom) : {}
    setFiche(proposition)
    setApercu(false)
    const d0 = donneesDepuisFiche({ ...travailleur }, marque, { type: t, duree_mois: mois, date_debut: '2000-01-01', date_fin: '2000-01-02', montants: {} })
    const manque = champsManquantsContrat(t, d0)
    // Sans date d'embauche, le parcours ne peut pas dater le contrat : on l'ouvre.
    setOuverts(CHAMPS_FICHE.filter(c => manque.includes(c.libelle) || proposition[c.cle] !== undefined
      || (c.cle === 'date_embauche' && !travailleur.date_embauche)).map(c => c.cle))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, travailleur?.id, contratRefuse?.id])

  // CDI : à la fin des 2 ans de CDD (ou après le dernier contrat), modifiable.
  function debutCDI(t) {
    return contratDuParcours({ type: 'CDI', dateEmbauche: t?.date_embauche, contratsExistants, aujourdhui: aujourdhuiISO() })?.date_debut
      || debutParDefaut(t, contratsExistants)
  }

  function changerType(t) {
    setType(t)
    if (t === 'CDI' && !contratRefuse) setDateDebut(debutCDI(trav))
    if (!contratRefuse) setMontants(montantsDepuisBareme(baremePour(baremes, trav.poste, t), t))
  }

  const estStage = type === 'Stage'
  const estCDI = type === 'CDI'
  const aujourdhui = aujourdhuiISO()
  const mois = estCDI ? null : (duree === 'autre' ? validerDureeLibre(dureeLibre).mois : duree)
  // Stage / CDD : le contrat en cours du parcours. Une correction après refus
  // garde les dates du contrat refusé ; un CDI garde la date choisie.
  const parcours = useMemo(() => {
    if (contratRefuse || estCDI) return null
    return contratDuParcours({ type, dureeMois: mois, dateEmbauche: trav.date_embauche, contratsExistants, aujourdhui })
  }, [contratRefuse, estCDI, type, mois, trav.date_embauche, contratsExistants, aujourdhui])
  const debut = parcours ? parcours.date_debut : dateDebut
  const fin = parcours ? parcours.date_fin
    : (estCDI || !mois || !debut ? null : calculerDateFin(debut, mois))
  const rang = parcours ? parcours.rang : (contratRefuse?.donnees?.rang || null)
  const coupe = parcours && parcours.limite === parcours.date_fin && parcours.duree_mois !== mois
  const nomType = estStage ? 'stage' : type

  const choix = {
    type, duree_mois: parcours ? parcours.duree_mois : mois, date_debut: debut, date_fin: fin, montants,
    ...(rang ? { rang } : {}),
  }
  const donnees = useMemo(() => donneesDepuisFiche(trav, marque, choix),
    [JSON.stringify(trav), marque, JSON.stringify(choix)]) // eslint-disable-line react-hooks/exhaustive-deps
  const manquants = travailleur ? champsManquantsContrat(type, donnees) : []

  const bareme = baremePour(baremes, trav.poste, type)

  async function generer() {
    setEnvoi(true)
    try {
      if (Object.keys(fiche).length) await completerFiche(travailleur.id, fiche)
      if (differeDuBareme(bareme, montants, type)) {
        const retenir = await demander(
          'Retenir ces montants ?',
          `Proposer ces montants pour tous les « ${trav.poste} » (${estStage ? 'stage' : 'CDD et CDI'}) ? Ils resteront modifiables.`,
          'Oui, retenir', 'Non',
        )
        if (retenir) await enregistrerBareme(trav.poste, type, montants).catch(() => {})
      }
      if (contratRefuse) await corrigerContratRefuse(contratRefuse, { travailleur: trav, choix }, ctx)
      else await genererContrats({ travailleur: trav, choixListe: [choix], demandeId }, ctx)
      const resto = travailleur.restaurants?.nom || 'son restaurant'
      Alert.alert('Contrat envoyé', `Le gérant de ${resto} va le faire signer à ${travailleur.nom}.`)
      onGenere?.()
    } catch (e) {
      Alert.alert('Contrat non envoyé', e.message)
    } finally {
      setEnvoi(false)
    }
  }

  const majMontant = (cle, v) => setMontants(m => ({ ...m, [cle]: v }))
  const champMontant = (cle, libelle, placeholder) => (
    <View style={{ flex: 1, minWidth: 140 }}>
      <Libelle styles={styles}>{libelle}</Libelle>
      <Champ styles={styles} colors={colors} keyboardType="number-pad" placeholder={placeholder}
        value={montants[cle] === null || montants[cle] === undefined ? '' : String(montants[cle])}
        onChangeText={v => majMontant(cle, v.replace(/\D/g, ''))} />
    </View>
  )

  if (!travailleur) return null

  return (
    <Feuille visible={visible} styles={styles} onFermer={onFermer}
      titre={contratRefuse ? 'Corriger le contrat refusé' : 'Générer un contrat'}
      sous={`${travailleur.nom} · ${travailleur.restaurants?.nom || ''}`}>

      {!modele && (
        <Info icone="⚠️" styles={styles} couleur="#C2462B" gras>
          Le modèle de contrat de ce restaurant n&apos;est pas encore prêt (pas de cachet ni de coordonnées). Enregistre un contrat papier en photo à la place.
        </Info>
      )}
      {contratRefuse?.motif_refus ? (
        <Info icone="⛔" styles={styles} couleur="#C2462B">Refusé par le travailleur : {contratRefuse.motif_refus}</Info>
      ) : null}

      <Libelle styles={styles}>Type de contrat</Libelle>
      <Puces styles={styles} actif={type} onChoisir={changerType} elements={TYPES_CONTRAT.map(t => ({ cle: t, label: t }))} />
      {estCDI && (
        <Info icone="⚖️" styles={styles} couleur="#C27C1A">
          Le texte du CDI est dérivé du CDD : faites-le relire par un juriste avant de l&apos;utiliser.
        </Info>
      )}

      {!estCDI && (
        <>
          <Libelle styles={styles}>Durée</Libelle>
          <Puces styles={styles} actif={duree} onChoisir={setDuree}
            elements={[...DUREES_MOIS.map(m => ({ cle: m, label: LIBELLE_DUREE[m] })), { cle: 'autre', label: 'Autre' }]} />
          {duree === 'autre' && (
            <Champ styles={styles} colors={colors} keyboardType="number-pad" placeholder="Nombre de mois (1 à 60)"
              value={dureeLibre} onChangeText={v => setDureeLibre(v.replace(/\D/g, ''))} />
          )}
        </>
      )}

      {estCDI || contratRefuse ? (
        <ChampDate label="Date de début" valeur={dateDebut} onChange={setDateDebut} couleur={principale} />
      ) : parcours ? (
        <View style={{ padding: 12, borderRadius: 12, backgroundColor: teinte(accent, '14'), marginTop: 10, gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>
            {ordinalFR(parcours.rang)} contrat {nomType} · du {formatFR(parcours.date_debut)} au {formatFR(parcours.date_fin)}
          </Text>
          <Text style={{ color: colors.textMuted }}>
            {parcours.rang > 1
              ? 'Seul ce contrat est généré : sa signature vaut pour les périodes déjà passées.'
              : "Premier contrat de ce type."}
          </Text>
        </View>
      ) : (
        <Info icone="📅" styles={styles}>
          {trav.date_embauche ? 'Choisis une durée.' : "Les dates partent de la date d'embauche : renseigne-la ci-dessous."}
        </Info>
      )}
      {(estCDI || contratRefuse) && fin ? <Info icone="🏁" styles={styles}>Fin du contrat : le {formatFR(fin)}</Info> : null}
      {coupe && !parcours.termine ? (
        <Info icone="✂️" styles={styles}>
          Raccourci à {parcours.duree_mois} mois : {estStage ? "le stage s'arrête à 1 an" : 'les CDD s\'arrêtent à 2 ans'} (le {formatFR(parcours.limite)}).
        </Info>
      ) : null}
      {parcours?.termine ? (
        <Info icone="⚠️" styles={styles} couleur="#C2462B" gras>
          {estStage
            ? `L'année de stage est finie depuis le ${formatFR(parcours.limite)} : il faudrait passer en CDD.`
            : `Les 2 ans de CDD sont finis depuis le ${formatFR(parcours.limite)} : il faudrait passer en CDI.`}
        </Info>
      ) : null}
      {contratRefuse && !estCDI && contratDejaTermine(fin, aujourdhui) ? (
        <Info icone="⚠️" styles={styles} couleur="#C2462B">
          Avec cette durée, le contrat serait déjà terminé le {formatFR(fin)}. Choisis une date de début plus récente ou une durée plus longue.
        </Info>
      ) : null}

      <Text style={[styles.resultat, { marginTop: 14 }]}>Rémunération{bareme ? ' — barème du poste' : ''}</Text>
      {estStage ? (
        <View style={{ flexDirection: 'row' }}>{champMontant('prime_journaliere', 'Prime journalière (F / jour)', 'Ex. 3000')}</View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Libelle styles={styles}>Catégorie</Libelle>
            <Champ styles={styles} colors={colors} placeholder="Ex. 1" value={String(montants.categorie ?? '')}
              onChangeText={v => majMontant('categorie', v)} />
          </View>
          {champMontant('salaire_categoriel', 'Salaire catégoriel (F)', 'Ex. 75000')}
          {champMontant('prime_tenue', 'Prime de tenue (F)', 'Ex. 3031')}
          {champMontant('indemnite_transport', 'Indemnité de transport (F)', 'Ex. 30000')}
        </View>
      )}

      <Text style={[styles.resultat, { marginTop: 14 }]}>Fiche du travailleur</Text>
      {CHAMPS_FICHE.filter(c => ouverts.includes(c.cle) || (c.secondaire && ouverts.includes('cni_numero'))).map(c => {
        const valeur = trav[c.cle] ?? ''
        const titre = c.titre || (c.secondaire ? 'NNI' : c.libelle)
        if (c.choix) {
          return (
            <View key={c.cle}>
              <Libelle styles={styles}>{titre}</Libelle>
              <Puces styles={styles} actif={valeur} onChoisir={v => setFiche(f => ({ ...f, [c.cle]: v }))} elements={c.choix} />
            </View>
          )
        }
        if (c.date) {
          return <ChampDate key={c.cle} label={titre} valeur={valeur} onChange={v => setFiche(f => ({ ...f, [c.cle]: v }))} couleur={principale} naissance={c.cle === 'date_naissance'} />
        }
        return (
          <View key={c.cle}>
            <Libelle styles={styles}>{titre}</Libelle>
            <Champ styles={styles} colors={colors} value={String(valeur)} placeholder={c.placeholder}
              onChangeText={v => setFiche(f => ({ ...f, [c.cle]: v }))} />
          </View>
        )
      })}
      {ouverts.length < CHAMPS_FICHE.length - 1 && (
        <TouchableOpacity onPress={() => setOuverts(CHAMPS_FICHE.map(c => c.cle))} style={{ paddingVertical: 8 }}>
          <Text style={{ color: accent, fontWeight: '700' }}>✏️ Voir / modifier toute la fiche</Text>
        </TouchableOpacity>
      )}

      {manquants.length > 0 && (
        <View style={{ padding: 12, borderRadius: 12, backgroundColor: teinte('#C2462B', '12'), marginTop: 10 }}>
          <Text style={{ color: '#C2462B', fontWeight: '700' }}>Il manque : {manquants.join(', ')}.</Text>
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Bouton flex styles={styles} couleur={accent} variante="contour" label={apercu ? "Masquer l'aperçu" : '👁 Aperçu'}
          onPress={() => setApercu(a => !a)} />
      </View>
      {apercu && <View style={{ marginTop: 12 }}><ApercuContrat donnees={donnees} /></View>}

      <View style={{ height: 14 }} />
      {envoi
        ? <ActivityIndicator size="large" color={accent} />
        : <Bouton grand styles={styles} couleur={principale} variante="plein"
          label={contratRefuse ? 'Renvoyer au gérant' : 'Générer et envoyer au gérant'}
          disabled={manquants.length > 0 || !modele || !debut} onPress={generer} />}
    </Feuille>
  )
}
