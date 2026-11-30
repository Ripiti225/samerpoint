# Ruptures de stock : produits à 0 depuis plus de 48 h

Demandé le 29/11/2026. Décisions prises par QCM le même soir. L'utilisateur était absent pendant la réalisation.

## Règle

Un produit est **en rupture** dans un restaurant quand, sur les inventaires **validés** des 30 derniers jours :

1. il a eu du stock (stock réel > 0) au moins une fois ;
2. tous les comptages qui suivent le dernier stock positif sont à 0 (ou moins) ;
3. le premier de ces 0 date d'au moins 48 h.

Un produit qui ne bouge jamais (toujours à 0 sur 30 jours) n'est pas signalé : on considère que le restaurant ne le vend pas. Pour les cas restants, le bouton « Pas vendu ici » retire le produit de la surveillance de ce restaurant. L'utilisateur a choisi « les deux » : la règle automatique et le bouton.

L'heure d'un comptage est l'enregistrement de la ligne d'inventaire. Les lignes sont réécrites à chaque sauvegarde du shift, donc cette heure correspond à la fin du shift.

## Où

- **Accueil manager, direction et RH** : un bandeau rouge, « 📦 32 produits à 0 depuis plus de 48 h », avec les trois restaurants les plus touchés. Le toucher ouvre Gestion du stock avec la section dépliée. La RH n'a pas la tuile Gestion du stock, mais le bandeau l'y mène quand même.
- **Gestion du stock** : une section « Ruptures » en haut, qui suit le filtre restaurant de l'écran. Chaque produit s'affiche avec sa durée (« depuis 56 h », puis « depuis 4 jours ») et un bouton « Pas vendu ici ». La liste « Produits non vendus » permet d'en remettre un sous surveillance (« Surveiller »).
- Ni l'inventaire du shift ni l'accueil du gérant (choix de l'utilisateur).

## Technique

- `supabase_ruptures_stock.sql` : la fonction `ruptures_stock(p_heures, p_jours)`, calculée en base pour ne pas faire transiter environ 70 000 lignes d'inventaire, et la table `stock_produits_ignores`. **À passer par l'utilisateur.** Tant qu'elle n'est pas passée, le bandeau reste caché et la section affiche un message.
- `lib/rupturesStock.js` : logique pure (durée, regroupement, textes), testée dans `lib/rupturesStock.test.mjs`.
- `lib/rupturesStockDb.js` : lecture et écriture, journal `stock_produit_ignore` / `stock_produit_surveille`.
- `components/stock/BandeauRuptures.js` et `components/stock/SectionRuptures.js`.

Contrôle sur les données du 29/11 (requête en lecture seule) : 32 ruptures dans 8 restaurants. Par exemple, les mini tacos de Palmeraie sont à 0 depuis le 06/11 et le chicken burger d'Oasis depuis le 31/10.
