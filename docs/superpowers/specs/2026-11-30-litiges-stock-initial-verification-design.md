# Litiges de stock initial visibles d'un jour sur l'autre — conception

Date : 30/11/2026. Écran : Vérification (manager, directeur).

## Problème

Les restaurants ne tournent pas 24 h/24. La caissière du soir compte son stock
en fermant ; la caissière du matin, le lendemain, recompte en ouvrant et corrige
le stock initial à la caisse si le chiffre est faux. La caisse transmet cette
correction à Samtrackly (`corrections_stock_initial`, script
`supabase_correction_stock_initial.sql`).

Le comptage du soir appartient au **point de la veille**, la correction arrive
**le lendemain**. Aujourd'hui :

1. Les litiges ne se voient que dans l'onglet Stock **d'un point**, pour le
   manager et le directeur. Rien ne dit qu'un point déjà vérifié a reçu un
   litige après coup.
2. « Confirmer la vérification » n'avertit pas d'un litige de stock initial non
   décidé (seulement des explications d'écart et des comptages vérificateur).
3. Le libellé « Réglé sur place » s'affiche aussi pour une correction sans
   litige, ce qui est faux.

Exemple réel : KMS, boisson 1000 F, soir du 28/11. Stock attendu
22 + 28 − 6 = 44, compté 46 (+2). Le 29 au matin : 44. Correction transmise
`SANS_LITIGE`, statut `appliquee`, 0 F.

## Règle métier (inchangée, déjà appliquée par la caisse)

Tout se juge par rapport au stock **attendu d'après les ventes** à la fin du
shift du soir.

- **Cas A — la caissière du soir avait noté trop.** Attendu 44, noté 46 (+2),
  le matin trouve 44. Rien n'a disparu : erreur de comptage. Pas de retenue,
  pas de décision. Caisse : `SANS_LITIGE`.
- **Cas B — il manque par rapport à ce qui a été noté.** Attendu 46, noté 46,
  le matin trouve 44. 2 boissons = 2 000 F disparues. Litige à décider :
  Valider = la caissière du soir paie ; Annuler = la caissière du matin paie.
  Caisse : `A_VALIDER` → `en_attente` (sauf réglé sur place par le code de la
  sortante ou d'un manager : `RECONNUE_SORTANT` / `VALIDEE_MANAGER`).

Validé par l'utilisateur le 30/11/2026. Aucun changement au calcul des montants
ni au pont POS.

## Ce qui change

### 1. Liste « Litiges de stock initial à décider » en haut de Vérification

- Visible pour manager et directeur, pour le restaurant sélectionné, au-dessus
  de la liste des points.
- Contient **tous** les litiges `en_attente` du restaurant, tous jours
  confondus, du plus ancien au plus récent. Masquée s'il n'y en a aucun.
- Chaque carte : produit, « noté le soir → trouvé le matin », caissière du soir
  et date de son point, caissière du matin et date de son point, explication,
  avertissement « shift débloqué sans comptage » si besoin, et les boutons
  existants Valider / Annuler avec leur montant.
- Toucher la date d'un point ouvre ce point.
- La décision passe par `decider_correction_stock_initial` (inchangée).

Nouvelle fonction SQL `litiges_stock_initial_a_decider(p_restaurant_id uuid)` :
mêmes colonnes que `corrections_stock_initial_du_point` + `statut_pos`,
`point_sortant_id`, `date_sortant`, `point_sortant_verifie`, `point_place_id`,
`date_place`. Le calcul des deux montants est partagé avec la fonction par
point (extraction d'une fonction interne commune, pas de copie).

### 2. Pastille « À revoir » sur un point déjà vérifié

- Dans la liste des points et dans le résumé du point : un point `verifie = true`
  qui porte un litige `en_attente` (comme sortant ou comme sur place) affiche une
  pastille orange « À revoir · 1 litige de stock » à la place de « Vérifié par… ».
- Calculé à la lecture : `verifie`, `verifie_par` et `verifie_at` ne sont jamais
  modifiés. La pastille disparaît dès la décision.
- Lecture : la liste de l'étape 1 donne, par point, le nombre de litiges en
  attente ; aucune requête supplémentaire par point.

### 3. Avertissement avant « Confirmer la vérification »

`inventaireEnAttente()` ajoute « N litige(s) de stock initial non décidé(s) »
quand le point en porte. On peut toujours valider quand même (comportement
actuel des autres avertissements).

### 4. Libellés

Dans `components/LitigesStockInitial.js` (et la nouvelle liste), selon
`statut` et `statut_pos` :

| statut | statut_pos | Libellé |
|---|---|---|
| `appliquee` | `SANS_LITIGE` | Sans litige : la caissière du soir avait mal compté, rien ne manque |
| `appliquee` | `RECONNUE_SORTANT` | Réglé sur place avec le code de la caissière du soir |
| `appliquee` | `VALIDEE_MANAGER` | Réglé sur place avec le code d'un manager |
| `information` | — | Pour information |
| `validee` / `annulee` | — | inchangés |

`corrections_stock_initial_du_point` renvoie aussi `statut_pos` (le type de
retour change : `DROP FUNCTION` puis `CREATE`, dans le même script).

### 5. Notification quand un litige arrive sur un point déjà vérifié

Dans `transmettre_correction_stock_initial`, quand le statut final est
`en_attente` et que le point de la caissière du soir (ou du matin) est déjà
vérifié :

- insertion dans `notifications` : type `litige_stock_point_verifie`, cible
  `manager` et `directeur`, restaurant concerné, message du type « KMS — point
  du 28/11 déjà vérifié : litige Boisson 1000 F (46 → 44, 2 000 F) à décider
  dans Vérification » ;
- envoi push par `net.http_post` vers la fonction `send-web-push` (même
  appel que les crons existants), sans bloquer la transmission : une erreur
  d'envoi ne fait jamais échouer le pont.

Une seule notification par correction (la transmission est déjà idempotente
par `pos_correction_id`).

## Hors périmètre

- Pas de changement aux montants, aux décisions ni au pont POS (Windows).
- Pas de note d'erreur de comptage pour le cas A (choix de l'utilisateur).
- Pas de notification pour un litige sur un point pas encore vérifié : il est
  déjà dans la liste et compté sur l'écran Litiges.

## Déploiement

- Script `supabase_litiges_stock_initial_liste.sql` (rejouable) : nouvelle
  fonction de liste, `statut_pos` dans la fonction par point, notification dans
  la transmission. À passer dans Samtrackly avant la publication du code.
  Tant qu'il n'est pas passé, l'écran fonctionne comme aujourd'hui (lecture en
  erreur = liste vide).
- Publication Vercel + EAS update à la fin du chantier seulement.

## Tests

- `lib/litigesStockInitial.test.mjs` (node:test) : libellé selon
  statut / statut_pos ; regroupement des litiges en attente par point (pastille
  « À revoir ») ; texte de l'avertissement singulier / pluriel. Le texte de la
  notification est construit en SQL et contrôlé par le test SQL ci-dessous.
- Push : notification dans l'app + Web Push (`send-web-push`) + Expo push
  (jetons `admin_push_tokens` des manager/directeur actifs), comme
  `alertes-stock`.
- SQL vérifié sur la vraie base dans une transaction annulée : correction
  `A_VALIDER` sur un point vérifié → une notification ; `SANS_LITIGE` → aucune ;
  rejeu de la même correction → pas de doublon.
- `npm run lint` à 0 erreur, export web sans erreur.
