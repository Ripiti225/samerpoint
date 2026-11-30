// ──────────────────────────────────────────────────────────────────────────────
// Trésorerie → À payer → Salaires : le détail d'un restaurant, travailleur par
// travailleur (dans la fiche du dû, FeuilleDetail).
//   Liste     : chaque travailleur, son montant, payé / en attente. On coche
//               ceux qu'on paie (montant modifiable) → « Payer la sélection ».
//   Détailler : saisir ou corriger le montant de chacun (pré-rempli avec le mois
//               précédent ; rempli tout seul par la validation d'un état de salaire).
//   Répartir  : dire à qui est allé un argent versé avant le détail.
// Logique : lib/salairesTravailleurs.js · base : lib/salairesTravailleursDb.js
// ──────────────────────────────────────────────────────────────────────────────
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity, View } from 'react-native'

import {
  LIBELLES_STATUT, basculerSelection, cibleDu, etatLignes, proposerLignes, resumeDetail, toutCocher, validerSaisie, verifierSelection,
} from '../../lib/salairesTravailleurs'
import {
  alignerDuSurDetail, chargerDetailSalaires, chargerPropositions, enregistrerLignes, payerSalaires, repartirDejaPaye,
} from '../../lib/salairesTravailleursDb'
import { aujourdhuiISO, fmt, libelleMoisCourt, peut, resteDu } from '../../lib/tresorerie'
import { Bouton, Champ, ChampCalendrier, Pastille, Puces, TitreSection, useStylesTreso } from './commun'

export function SectionSalairesTravailleurs({ du, paiements, donnees, niveau, nomResto, user, apres, onDetailConnu }) {
  const { styles, colors } = useStylesTreso()
  const [detail, setDetail] = useState(null)       // { lignes, allocations, migration }
  const [erreur, setErreur] = useState('')
  const [mode, setMode] = useState('liste')        // liste | detailler | payer | repartir
  const [selection, setSelection] = useState({})   // { ligneId: montant tapé }

  const peutPayer = peut(niveau, 'payer')
  const peutDetailler = peut(niveau, 'saisir_salaires')

  async function charger() {
    setErreur('')
    try {
      const d = await chargerDetailSalaires(du.id)
      setDetail(d)
      onDetailConnu?.(d.lignes.length > 0)
    } catch (e) {
      setErreur(e.message)
      setDetail({ lignes: [], allocations: [], migration: false })
    }
  }

  useEffect(() => { setMode('liste'); setSelection({}); charger() }, [du.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const lignesEtat = useMemo(() => (detail ? etatLignes(detail.lignes, detail.allocations) : []), [detail])
  const resume = useMemo(
    () => (detail ? resumeDetail({ du, lignes: detail.lignes, allocations: detail.allocations, paiements }) : null),
    [detail, du, paiements],
  )

  async function apresEcriture() {
    setMode('liste')
    setSelection({})
    await charger()
    await apres()
  }

  if (!detail) {
    return <View style={styles.carte}><ActivityIndicator color={colors.primary} /></View>
  }
  if (detail.migration) {
    return (
      <View style={styles.carte}>
        <Text style={[styles.itemTitre, { fontSize: 15 }]}>Par travailleur</Text>
        <Text style={styles.petit}>Disponible après le passage de supabase_salaires_par_travailleur.sql dans Supabase.</Text>
      </View>
    )
  }

  const titre = <TitreSection icone="account-group-outline" couleur="#2F6FD8" titre="Par travailleur"
    droite={detail.lignes.length ? `${resume.enAttente} en attente` : null} />

  if (mode === 'detailler') {
    return (
      <>
        {titre}
        <EditeurDetail du={du} detail={detail} lignesEtat={lignesEtat} user={user} peutAligner={peutDetailler}
          onAnnuler={() => setMode('liste')} onEnregistre={apresEcriture} />
      </>
    )
  }
  if (mode === 'payer' || mode === 'repartir') {
    return (
      <>
        {titre}
        <Paiement du={du} mode={mode} selection={selection} lignesEtat={lignesEtat} donnees={donnees} nomResto={nomResto}
          plafond={mode === 'payer' ? resteDu(du, paiements) : resume.nonReparti} user={user}
          onAnnuler={() => setMode('liste')} onEnregistre={apresEcriture} />
      </>
    )
  }

  const aPayer = lignesEtat.filter(l => l.reste > 0)
  const verif = verifierSelection(selection, lignesEtat, resteDu(du, paiements))
  const nbCoches = Object.keys(selection).length

  return (
    <>
      {titre}
      <View style={styles.carte}>
        {erreur ? <Text style={[styles.petit, { color: colors.error }]}>{erreur}</Text> : null}
        {!detail.lignes.length ? (
          <>
            <Text style={styles.petit}>
              Ces salaires ne sont pas encore détaillés. Indiquez le montant de chaque travailleur pour payer les uns et faire patienter les autres.
            </Text>
            {peutDetailler && <Bouton icone="account-multiple-plus-outline" titre="Détailler par travailleur" style={{ marginTop: 10 }} onPress={() => setMode('detailler')} />}
            {!peutDetailler && <Text style={[styles.petit, { marginTop: 6 }]}>La RH ou le propriétaire peut faire ce détail.</Text>}
          </>
        ) : (
          <>
            {resume.ecart !== 0 && (
              <Text style={[styles.petit, { color: colors.warningDark, fontWeight: '700', marginBottom: 6 }]}>
                {resume.ecart > 0
                  ? `Le détail dépasse les salaires à verser de ${fmt(resume.ecart)} F.`
                  : `Il manque ${fmt(-resume.ecart)} F dans le détail par rapport aux salaires à verser.`}
              </Text>
            )}
            {resume.nonReparti > 0 && (
              <Text style={[styles.petit, { color: colors.warningDark, marginBottom: 6 }]}>
                {fmt(resume.nonReparti)} F déjà versés ne sont attribués à personne.
              </Text>
            )}
            {lignesEtat.map(l => (
              <LigneTravailleur key={l.id} ligne={l} coche={l.id in selection} montant={selection[l.id]}
                cochable={(peutPayer || peutDetailler) && l.reste > 0}
                onBasculer={() => setSelection(s => basculerSelection(s, l))}
                onMontant={t => setSelection(s => ({ ...s, [l.id]: t.replace(/[^\d]/g, '') }))} />
            ))}
            <View style={[styles.ligne, { marginTop: 6 }]}>
              <Text style={styles.ligneLabel}>Reste aux travailleurs</Text>
              <Text style={[styles.ligneValeur, { fontWeight: '800' }]}>{fmt(resume.resteTravailleurs)} F</Text>
            </View>

            {aPayer.length > 0 && (peutPayer || peutDetailler) && (
              <View style={[styles.rangee, { marginTop: 8 }]}>
                <Bouton style={{ flex: 1 }} secondaire icone="checkbox-multiple-marked-outline"
                  titre={nbCoches === aPayer.length ? 'Tout décocher' : 'Tout cocher'}
                  onPress={() => setSelection(nbCoches === aPayer.length ? {} : toutCocher(lignesEtat))} />
              </View>
            )}
            {nbCoches > 0 && verif.erreurs.length > 0 && (
              <Text style={[styles.petit, { color: colors.error, marginTop: 6 }]}>{verif.erreurs[0]}</Text>
            )}
            {peutPayer && nbCoches > 0 && (
              <Bouton icone="cash-fast" style={{ marginTop: 8 }} desactive={verif.erreurs.length > 0}
                titre={`Payer ${nbCoches} travailleur${nbCoches > 1 ? 's' : ''} · ${fmt(verif.total)} F`}
                onPress={() => setMode('payer')} />
            )}
            {peutPayer && nbCoches > 0 && resume.nonReparti > 0 && (
              <Bouton secondaire icone="history" style={{ marginTop: 8 }}
                titre={`Déjà payés avant (${fmt(resume.nonReparti)} F à répartir)`}
                onPress={() => setMode('repartir')} />
            )}
            {peutDetailler && (
              <Bouton secondaire icone="pencil-outline" titre="Modifier le détail" style={{ marginTop: 8 }} onPress={() => setMode('detailler')} />
            )}
          </>
        )}
      </View>
    </>
  )
}

// ── Une ligne : case, nom, montant, état ; montant à payer modifiable ───────

function LigneTravailleur({ ligne: l, coche, montant, cochable, onBasculer, onMontant }) {
  const { styles, colors } = useStylesTreso()
  const couleur = l.statut === 'paye' ? colors.successDark : l.statut === 'partiel' ? colors.warningDark : colors.textSecondary
  return (
    <View style={[styles.item, { flexWrap: 'wrap' }]}>
      <TouchableOpacity disabled={!cochable} onPress={onBasculer} style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minHeight: 44, gap: 10 }}
        accessibilityRole="checkbox" accessibilityState={{ checked: coche, disabled: !cochable }} accessibilityLabel={`${l.nom}, ${fmt(l.reste)} F à recevoir`}>
        <MaterialCommunityIcons
          name={l.statut === 'paye' ? 'check-circle' : coche ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={24} color={l.statut === 'paye' ? colors.success : coche ? colors.primary : colors.textMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.itemTitre} numberOfLines={1}>{l.nom}</Text>
          <Text style={[styles.petit, { color: couleur }]}>
            {fmt(l.montant)} F · {LIBELLES_STATUT[l.statut]}{l.statut === 'partiel' ? ` (reste ${fmt(l.reste)} F)` : ''}{l.poste ? ` · ${l.poste}` : ''}
          </Text>
        </View>
      </TouchableOpacity>
      {coche && (
        <TextInput value={montant} onChangeText={onMontant} keyboardType="number-pad" placeholder="0"
          placeholderTextColor={colors.textPlaceholder} accessibilityLabel={`Montant payé à ${l.nom}`}
          style={[styles.input, { width: 120, minHeight: 44, textAlign: 'right', marginLeft: 8 }]} />
      )}
    </View>
  )
}

// ── Saisie / correction du détail ────────────────────────────────────────────

function EditeurDetail({ du, detail, lignesEtat, user, peutAligner, onAnnuler, onEnregistre }) {
  const { styles, colors } = useStylesTreso()
  const [lignes, setLignes] = useState(null)
  const [autres, setAutres] = useState([])     // travailleurs du restaurant pas encore dans la liste
  const [nomLibre, setNomLibre] = useState('')
  const [occupe, setOccupe] = useState(false)
  const cible = cibleDu(du)
  const payesParLigne = Object.fromEntries(lignesEtat.map(l => [l.id, l.paye]))

  useEffect(() => {
    let vivant = true
    chargerPropositions(du)
      .then(p => {
        if (!vivant) return
        if (detail.lignes.length) {
          const existantes = detail.lignes.map(l => ({ ...l, montant: String(l.montant) }))
          const dedans = new Set(existantes.map(l => l.travailleur_id).filter(Boolean))
          setLignes(existantes.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')))
          setAutres(proposerLignes({ travailleurs: p.travailleurs.filter(t => !dedans.has(t.id)) }))
        } else {
          setLignes(proposerLignes(p))
          setAutres([])
        }
      })
      .catch(e => { if (vivant) { Alert.alert('Salaires', e.message); setLignes([]) } })
    return () => { vivant = false }
  }, [du.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!lignes) return <View style={styles.carte}><ActivityIndicator color={colors.primary} /></View>

  const v = validerSaisie({ lignes, cible, payesParLigne })
  const changer = (i, montant) => setLignes(ls => ls.map((l, j) => (j === i ? { ...l, montant: montant.replace(/[^\d]/g, '') } : l)))

  function ajouterTravailleur(t) {
    setLignes(ls => [...ls, t])
    setAutres(as => as.filter(a => a.travailleur_id !== t.travailleur_id))
  }
  function ajouterLibre() {
    const nom = nomLibre.trim()
    if (!nom) return
    setLignes(ls => [...ls, { travailleur_id: null, nom, poste: null, montant: '' }])
    setNomLibre('')
  }

  async function enregistrer(aligner) {
    if (v.erreurs.length) { Alert.alert('Détail incomplet', v.erreurs.join('\n')); return }
    if (v.ecart !== 0 && !aligner) return
    setOccupe(true)
    try {
      if (aligner) await alignerDuSurDetail({ du, total: v.total }, user)
      await enregistrerLignes({ du, lignes: v.lignes, existantes: detail.lignes, payesParLigne }, user)
      await onEnregistre()
    } catch (e) {
      Alert.alert('Non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  return (
    <View style={styles.carte}>
      <Text style={styles.petit}>
        Montant de chaque travailleur pour {libelleMoisCourt(du.mois)}. Pré-rempli avec le mois précédent quand il existe ; laissez vide pour quelqu'un qui ne touche rien.
      </Text>
      {lignes.map((l, i) => (
        <View key={l.id || l.travailleur_id || `libre-${i}`} style={styles.item}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.itemTitre} numberOfLines={1}>{l.nom}</Text>
            {(l.poste || payesParLigne[l.id] > 0) && (
              <Text style={styles.petit}>{[l.poste, payesParLigne[l.id] > 0 ? `déjà reçu ${fmt(payesParLigne[l.id])} F` : ''].filter(Boolean).join(' · ')}</Text>
            )}
          </View>
          <TextInput value={String(l.montant ?? '')} onChangeText={t => changer(i, t)} keyboardType="number-pad" placeholder="0"
            placeholderTextColor={colors.textPlaceholder} accessibilityLabel={`Salaire de ${l.nom}`}
            style={[styles.input, { width: 120, minHeight: 44, textAlign: 'right' }]} />
        </View>
      ))}

      {autres.length > 0 && (
        <>
          <Text style={[styles.label, { marginTop: 10 }]}>Ajouter quelqu'un de l'équipe</Text>
          <Puces options={autres.map(a => ({ valeur: a.travailleur_id, label: `+ ${a.nom}` }))}
            valeur={null} onChange={id => ajouterTravailleur(autres.find(a => a.travailleur_id === id))} />
        </>
      )}
      <View style={[styles.rangee, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1 }}>
          <Champ label="Autre personne (hors équipe)" value={nomLibre} onChangeText={setNomLibre} placeholder="Nom" />
        </View>
        <Bouton secondaire icone="plus" titre="Ajouter" style={{ marginBottom: 12 }} desactive={!nomLibre.trim()} onPress={ajouterLibre} />
      </View>

      <View style={styles.ligne}>
        <Text style={styles.ligneLabel}>Total du détail</Text>
        <Text style={[styles.ligneValeur, { fontWeight: '800' }]}>{fmt(v.total)} F</Text>
      </View>
      <View style={styles.ligne}>
        <Text style={styles.ligneLabel}>Salaires à verser{Number(du.retenue_litiges) > 0 ? ' (après retenue)' : ''}</Text>
        <Text style={styles.ligneValeur}>{fmt(cible)} F</Text>
      </View>
      {v.ecart !== 0 && (
        <Text style={[styles.petit, { color: colors.warningDark, fontWeight: '700', marginBottom: 8 }]}>
          {v.ecart > 0 ? `Le détail dépasse de ${fmt(v.ecart)} F.` : `Il manque ${fmt(-v.ecart)} F.`} Corrigez les montants, ou mettez les salaires du restaurant à {fmt(v.total)} F.
        </Text>
      )}

      <View style={[styles.rangee, { marginTop: 6 }]}>
        <Bouton style={{ flex: 1 }} secondaire titre="Annuler" onPress={onAnnuler} />
        {v.ecart === 0 && <Bouton style={{ flex: 1 }} icone="check" titre="Enregistrer" occupe={occupe} onPress={() => enregistrer(false)} />}
      </View>
      {v.ecart !== 0 && peutAligner && v.total > 0 && (
        <Bouton icone="swap-vertical" style={{ marginTop: 8 }} occupe={occupe}
          titre={`Mettre les salaires à ${fmt(v.total)} F et enregistrer`} onPress={() => enregistrer(true)} />
      )}
    </View>
  )
}

// ── Paiement de la sélection (ou répartition d'un argent déjà versé) ─────────

function Paiement({ du, mode, selection, lignesEtat, donnees, nomResto, plafond, user, onAnnuler, onEnregistre }) {
  const { styles, colors } = useStylesTreso()
  const [source, setSource] = useState(null)
  const [date, setDate] = useState(aujourdhuiISO())
  const [note, setNote] = useState('')
  const [occupe, setOccupe] = useState(false)
  const repartir = mode === 'repartir'
  const v = verifierSelection(selection, lignesEtat, plafond)
  const noms = lignesEtat.filter(l => l.id in selection).map(l => l.nom)

  const sources = [
    ...donnees.comptes.map(c => ({ valeur: c.id, label: c.nom })),
    ...(donnees.comptes.some(c => c.nom === 'Espèces') ? [] : [{ valeur: 'especes', label: 'Espèces' }]),
  ]

  async function enregistrer() {
    if (v.erreurs.length) { Alert.alert('Paiement', v.erreurs.join('\n')); return }
    if (!repartir && !source) { Alert.alert('Source manquante', 'Choisissez d\'où part l\'argent : BACI, SIB ou espèces.'); return }
    if (!repartir && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { Alert.alert('Date invalide', 'Choisissez la date dans le calendrier.'); return }
    setOccupe(true)
    try {
      if (repartir) {
        await repartirDejaPaye({ du, parts: v.parts }, user)
      } else {
        const compte = source === 'especes' ? null : source
        const libelle = `Salaires · ${du.restaurant_id ? nomResto(du.restaurant_id) : 'Administration'} · ${libelleMoisCourt(du.mois)} · ${noms.length > 3 ? `${noms.length} travailleurs` : noms.join(', ')}`
        await payerSalaires({ du, parts: v.parts, source: compte ? 'compte' : 'especes', compteId: compte, date, libelle, note }, user)
      }
      await onEnregistre()
    } catch (e) {
      Alert.alert('Paiement non enregistré', e?.message || 'Réessayez.')
    } finally {
      setOccupe(false)
    }
  }

  return (
    <View style={styles.carte}>
      <View style={styles.carteEntete}>
        <Pastille icone={repartir ? 'history' : 'cash-fast'} couleur={colors.success} taille={38} />
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{repartir ? 'Déjà payés avant le détail' : 'À verser maintenant'}</Text>
          <Text style={[styles.grand, { marginTop: 0, fontSize: 24 }]}>{fmt(v.total)} F</Text>
        </View>
      </View>
      <Text style={[styles.petit, { marginBottom: 10 }]}>
        {noms.join(', ')}. {repartir
          ? `Aucun nouvel argent ne sort : on indique seulement à qui sont allés ${fmt(v.total)} F déjà versés.`
          : 'Les autres travailleurs restent en attente.'}
      </Text>
      {v.erreurs.length > 0 && <Text style={[styles.petit, { color: colors.error, marginBottom: 8 }]}>{v.erreurs[0]}</Text>}
      {!repartir && (
        <>
          <Text style={styles.label}>Payé depuis</Text>
          <Puces options={sources} valeur={source} onChange={setSource} />
          <ChampCalendrier label="Date du versement" valeur={date} onChange={setDate} />
          <Champ label="Note (facultatif)" value={note} onChangeText={setNote} placeholder="Ex : première tranche" multiline />
        </>
      )}
      <View style={styles.rangee}>
        <Bouton style={{ flex: 1 }} secondaire titre="Retour" onPress={onAnnuler} />
        <Bouton style={{ flex: 1 }} icone="check" titre={repartir ? 'Enregistrer' : 'Payer'} occupe={occupe} desactive={v.erreurs.length > 0} onPress={enregistrer} />
      </View>
    </View>
  )
}
