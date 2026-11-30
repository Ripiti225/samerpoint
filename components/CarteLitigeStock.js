import { useMemo } from 'react'
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { libelleLitigeStock } from '../lib/litigesStockInitial'

const fcfa = (n) => `${Math.round(n || 0).toLocaleString('fr-FR')} F`
const jour = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—')

// Un litige de stock initial. Valider : le sortant paie. Annuler : le caissier
// sur place paie. Le stock de la caisse ne change pas, seule la retenue bouge.
// onOuvrirPoint (facultatif) affiche les points du soir et du matin, touchables.
export default function CarteLitigeStock({ litige: l, enCours, onDecider, onOuvrirPoint }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])

  function confirmer(decision) {
    const valider = decision === 'validee'
    const nom = valider ? l.caissier_sortant_nom || 'Le caissier sortant' : l.caissier_place_nom || 'Le caissier sur place'
    const montant = valider ? l.montant_si_valide : l.montant_si_annule
    Alert.alert(
      valider ? 'Valider ce litige ?' : 'Annuler cette correction ?',
      `${nom} paiera ${fcfa(montant)}.`,
      [
        { text: 'Retour', style: 'cancel' },
        { text: 'Confirmer', onPress: () => onDecider(l, decision) },
      ],
    )
  }

  const libelle = libelleLitigeStock(l.statut, l.statut_pos)
  return (
    <View style={styles.carte}>
      <Text style={styles.produit}>{l.produit_nom} : {l.stock_reporte} → {l.stock_corrige}</Text>
      <Text style={styles.ligne}>
        Corrigé par {l.saisi_par_nom || l.caissier_place_nom || '—'} · Sortant : {l.caissier_sortant_nom || '—'}
      </Text>
      {onOuvrirPoint && (
        <View style={styles.dates}>
          <TouchableOpacity
            disabled={!l.point_sortant_id}
            onPress={() => onOuvrirPoint(l.point_sortant_id)}
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir le point du ${jour(l.date_sortant)}`}
          >
            <Text style={styles.lien}>
              Soir : point du {jour(l.date_sortant)}{l.point_sortant_verifie ? ' (déjà vérifié)' : ''}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!l.point_place_id}
            onPress={() => onOuvrirPoint(l.point_place_id)}
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir le point du ${jour(l.date_place)}`}
          >
            <Text style={styles.lien}>Matin : point du {jour(l.date_place)}</Text>
          </TouchableOpacity>
        </View>
      )}
      <Text style={styles.ligne}>« {l.explication} »</Text>
      {l.shift_intermediaire_debloque && (
        <Text style={styles.alerte}>
          Un shift a été débloqué sans comptage entre les deux : le chiffre vient d’un caissier plus ancien.
        </Text>
      )}
      {l.statut !== 'en_attente' ? (
        <Text style={styles.statut}>
          {libelle}{l.decide_par ? ` · ${l.decide_par}` : ''}{l.nouveau_montant ? ` · ${fcfa(l.nouveau_montant)}` : ''}
        </Text>
      ) : enCours ? (
        <ActivityIndicator color={colors.primary} style={styles.chargement} />
      ) : (
        <>
          {!l.sortant_arrive && <Text style={styles.alerte}>Le shift du sortant n’est pas encore arrivé.</Text>}
          <View style={styles.boutons}>
            <TouchableOpacity
              style={[styles.bouton, styles.valider, !l.sortant_arrive && styles.inactif]}
              disabled={!l.sortant_arrive}
              onPress={() => confirmer('validee')}
              accessibilityRole="button"
            >
              <Text style={styles.boutonTxt}>
                Valider : le sortant paie{l.montant_si_valide != null ? ` ${fcfa(l.montant_si_valide)}` : ''}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.bouton, styles.annuler]}
              onPress={() => confirmer('annulee')}
              accessibilityRole="button"
            >
              <Text style={styles.boutonTxt}>Annuler : sur place paie {fcfa(l.montant_si_annule)}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  carte: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 8, backgroundColor: colors.surface },
  produit: { fontSize: 15, fontWeight: '700', color: colors.text },
  ligne: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, marginTop: 2 },
  lien: { fontSize: 13, color: colors.primary, fontWeight: '600', paddingVertical: 8 },
  alerte: { fontSize: 13, color: colors.warningDark, marginTop: 6, fontWeight: '600' },
  statut: { fontSize: 13, color: colors.textMuted, marginTop: 8, fontWeight: '700' },
  chargement: { marginTop: 10 },
  boutons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  bouton: { flexGrow: 1, flexBasis: 160, minHeight: 48, borderRadius: 8, padding: 10, alignItems: 'center', justifyContent: 'center' },
  valider: { backgroundColor: '#3B6D11' },
  annuler: { backgroundColor: '#A32D2D' },
  inactif: { opacity: 0.5 },
  boutonTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 13, textAlign: 'center' },
})
