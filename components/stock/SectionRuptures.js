// Gestion du stock : section « Ruptures » en haut de l'écran. Produits à 0
// depuis plus de 48 h, par restaurant (filtre restaurant de l'écran respecté).
// « Pas vendu ici » retire un produit de la surveillance pour ce restaurant ;
// « Produits non vendus » les liste et permet de les surveiller à nouveau.
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'

import { HEURES_RUPTURE, filtrerRestaurant, libelleDepuis, regrouperParRestaurant } from '../../lib/rupturesStock'
import { chargerProduitsIgnores, chargerRuptures, ignorerProduit, surveillerProduit } from '../../lib/rupturesStockDb'

const ROUGE = '#B91C1C'

export default function SectionRuptures({ restaurantId, restaurants, ouvertParDefaut, ctx, colors }) {
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [ouvert, setOuvert] = useState(!!ouvertParDefaut)
  const [voirIgnores, setVoirIgnores] = useState(false)
  const [donnees, setDonnees] = useState(null)
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(null)

  useEffect(() => { charger() }, [])

  async function charger() {
    setErreur('')
    try {
      const [r, ignores] = await Promise.all([chargerRuptures(), chargerProduitsIgnores()])
      setDonnees({ ...r, ignores })
    } catch (e) {
      setErreur(e.message)
      setDonnees({ ruptures: [], ignores: [], migration: false })
    }
  }

  async function agir(cle, action) {
    setOccupe(cle)
    try {
      await action()
      await charger()
    } catch (e) {
      Alert.alert('Stock', e.message)
    } finally {
      setOccupe(null)
    }
  }

  function confirmerIgnorer(resto, p) {
    Alert.alert(
      'Pas vendu ici ?',
      `« ${p.produit_nom} » ne sera plus signalé en rupture pour ${String(resto.nom).trim()}. Vous pourrez le surveiller à nouveau plus bas.`,
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Pas vendu ici', onPress: () => agir(`${resto.id}:${p.produit_id}`, () => ignorerProduit({ restaurantId: resto.id, produitId: p.produit_id, produitNom: p.produit_nom }, ctx)) },
      ],
    )
  }

  if (!donnees) {
    return <View style={styles.bloc}><ActivityIndicator color={ROUGE} /></View>
  }
  if (donnees.migration) {
    return (
      <View style={styles.bloc}>
        <Text style={styles.titre}>📦 Ruptures de stock</Text>
        <Text style={styles.petit}>Disponible après le passage de la migration supabase_ruptures_stock.sql.</Text>
      </View>
    )
  }

  const ruptures = filtrerRestaurant(donnees.ruptures, restaurantId)
  const groupes = regrouperParRestaurant(ruptures, restaurants)
  const ignores = filtrerRestaurant(donnees.ignores, restaurantId)
  const nomResto = id => String(restaurants.find(r => r.id === id)?.nom || 'Restaurant').trim()

  return (
    <View style={[styles.bloc, ruptures.length > 0 && { borderColor: ROUGE + '66' }]}>
      <TouchableOpacity onPress={() => setOuvert(!ouvert)} style={styles.tete} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={[styles.titre, ruptures.length > 0 && { color: ROUGE }]}>
            {ouvert ? '▾' : '▸'} 📦 Ruptures : {ruptures.length} produit{ruptures.length > 1 ? 's' : ''}
          </Text>
          <Text style={styles.petit}>À 0 dans l'inventaire depuis plus de {HEURES_RUPTURE} h, après avoir eu du stock ces 30 derniers jours.</Text>
        </View>
      </TouchableOpacity>
      {erreur ? <Text style={[styles.petit, { color: ROUGE }]}>{erreur}</Text> : null}

      {ouvert && (
        <>
          {!groupes.length && <Text style={[styles.petit, { marginTop: 8 }]}>Aucune rupture en ce moment. ✅</Text>}
          {groupes.map(g => (
            <View key={g.restaurant.id} style={{ marginTop: 10 }}>
              <Text style={styles.resto}>🏪 {String(g.restaurant.nom).trim()} · {g.produits.length}</Text>
              {g.produits.map(p => {
                const cle = `${g.restaurant.id}:${p.produit_id}`
                return (
                  <View key={cle} style={styles.ligne}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.produit} numberOfLines={2}>{p.produit_nom}</Text>
                      <Text style={[styles.petit, { color: ROUGE }]}>À 0 {libelleDepuis(p.depuis)}</Text>
                    </View>
                    <TouchableOpacity disabled={!!occupe} onPress={() => confirmerIgnorer(g.restaurant, p)} style={styles.bouton}
                      accessibilityRole="button" accessibilityLabel={`${p.produit_nom} : pas vendu ici`}>
                      {occupe === cle ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Text style={styles.boutonTxt}>Pas vendu ici</Text>}
                    </TouchableOpacity>
                  </View>
                )
              })}
            </View>
          ))}

          {ignores.length > 0 && (
            <TouchableOpacity onPress={() => setVoirIgnores(!voirIgnores)} style={{ marginTop: 14, minHeight: 44, justifyContent: 'center' }}>
              <Text style={styles.lien}>{voirIgnores ? '▾' : '▸'} Produits non vendus, jamais signalés ({ignores.length})</Text>
            </TouchableOpacity>
          )}
          {voirIgnores && ignores.map(i => {
            const cle = `${i.restaurant_id}:${i.produit_id}`
            return (
              <View key={cle} style={styles.ligne}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.produit} numberOfLines={2}>{i.produit_nom || i.produit_id}</Text>
                  <Text style={styles.petit}>{nomResto(i.restaurant_id)}{i.cree_par_nom ? ` · retiré par ${i.cree_par_nom}` : ''}</Text>
                </View>
                <TouchableOpacity disabled={!!occupe} style={styles.bouton}
                  onPress={() => agir(cle, () => surveillerProduit({ restaurantId: i.restaurant_id, produitId: i.produit_id, produitNom: i.produit_nom }, ctx))}>
                  {occupe === cle ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Text style={styles.boutonTxt}>Surveiller</Text>}
                </TouchableOpacity>
              </View>
            )
          })}
        </>
      )}
    </View>
  )
}

function makeStyles(c) {
  return StyleSheet.create({
    bloc: { marginTop: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
    tete: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    titre: { fontSize: 15, fontWeight: '800', color: c.text },
    petit: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
    resto: { fontSize: 13, fontWeight: '800', color: c.text, marginBottom: 4 },
    ligne: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border },
    produit: { fontSize: 14, fontWeight: '600', color: c.text },
    bouton: { minHeight: 44, minWidth: 96, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    boutonTxt: { fontSize: 12, fontWeight: '700', color: c.textSecondary },
    lien: { fontSize: 13, fontWeight: '700', color: '#534AB7' },
  })
}
