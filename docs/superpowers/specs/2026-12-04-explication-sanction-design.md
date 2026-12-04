# Demande d'explication — photo et sanction à la réponse récupérée

Date : 04/12/2026. Conception validée par l'utilisateur.

## But

Quand la direction ou la RH marque « ✅ Réponse récupérée » sur une demande d'explication, l'application
demande aussi :
- une **photo facultative** (la réponse écrite du travailleur) ;
- la **sanction décidée**, obligatoire, conforme au Code du travail ivoirien et au règlement intérieur.

Une mise à pied a des **dates** et entraîne une **retenue sur la paie**.

## Décisions de l'utilisateur (04/12)

| Sujet | Choix |
|---|---|
| Liste des sanctions | Aucune sanction · Avertissement écrit · Blâme · Mise à pied · Licenciement pour faute · Autre (texte libre) |
| Sanction | Obligatoire pour confirmer (« Aucune sanction » compte comme un choix) |
| Mise à pied | Dates du… au… (1 à 8 jours) + retenue sur la paie |
| Lettre | PDF « Lettre de sanction » à imprimer, rien pour « Aucune sanction » |
| Visibilité | Gérant prévenu (notification + push) et sanction visible sur sa carte |
| Présences | Simple avertissement pendant la mise à pied, le pointage reste possible |
| 41 anciennes « Réponse récupérée » | Rien : elles restent sans sanction |

## 1. Fenêtre « Réponse récupérée » (app/demandes-explication-admin.js)

Ordre des champs :
1. **Note** sur la réponse — facultative (existe déjà).
2. **Photo** — facultative. `usePhoto().prendrePhoto('reponses_explication')` (appareil ou galerie, bucket
   `photos`, seul bucket écrivable). Vignette avec `miniature()` (obligatoire pour Safari iPhone). Une photo
   restée en attente (hors ligne, `estPhotoEnAttente`) est refusée avec un message clair, comme pour les contrats.
3. **Sanction** — puces, une seule choisie :
   - `aucune` « Aucune sanction (réponse acceptée) »
   - `avertissement` « Avertissement écrit »
   - `blame` « Blâme »
   - `mise_a_pied` « Mise à pied » → deux champs date au calendrier (`ChampDate`, jamais de date tapée) :
     **du** et **au**. Durée affichée « 3 jours ». Bornes : fin ≥ début, 1 à 8 jours calendaires.
   - `licenciement` « Licenciement pour faute »
   - `autre` « Autre » → champ texte obligatoire.
4. Bouton **« ✅ Confirmer »** grisé tant que la sanction n'est pas complète. Le message sous le bouton dit ce
   qui manque (« Choisis la sanction », « Indique les dates de la mise à pied », « Huit jours au plus »…).

La vérification est une fonction pure `verifierSanction(saisie)` dans `lib/sanctions.js` → `{ ok, erreur }`.
Le serveur la double par des contraintes CHECK (section 3).

## 2. Après confirmation

- Mise à jour de la demande : statut `reponse_recuperee` (inchangé) + champs de la sanction + photo.
- **Carte** (`components/demandes/Cartes.js`, commune gérant / direction) : ligne
  « ⚖️ Sanction : Mise à pied du 05/12 au 07/12 (3 j) » (libellé par `libelleSanction()`), et la vignette de la
  photo (toucher = ouverture comme le fichier déposé par le gérant, `voirFichier`).
- **Gérants du restaurant prévenus** : `creerNotification` (type `explication_sanction`, `cible_role: ['gerant']`,
  `restaurant_id`, Web Push compris) + push de l'app installée (`envoyerNotifSanction`, titre « ⚖️ Sanction décidée »).
- **Journal** : `journaliser({ action: 'explication_sanction', details: '<nom> — <libellé>' })`.
- **Bouton « 📄 Lettre de sanction »** sur la carte, côté direction ET côté gérant, sauf pour `aucune`.

## 3. Données — migration `supabase_explication_sanction.sql` (Samtrackly, rejouable)

Colonnes ajoutées à `demandes_explication` :

| Colonne | Type | Rôle |
|---|---|---|
| `sanction` | text, CHECK in (`aucune`,`avertissement`,`blame`,`mise_a_pied`,`licenciement`,`autre`) | sanction décidée |
| `sanction_autre` | text | texte de « Autre » (obligatoire si `autre`) |
| `mise_a_pied_debut` | date | premier jour |
| `mise_a_pied_fin` | date | dernier jour |
| `sanction_par_nom` | text | qui a décidé |
| `sanction_at` | timestamptz | quand |
| `reponse_photo_url` | text | photo prise à la récupération (le fichier déposé par le gérant reste dans `reponse_fichier_url`) |

Contraintes :
- `mise_a_pied` ⇔ deux dates présentes, `fin >= debut`, `fin - debut <= 7` (8 jours au plus) ;
- `autre` ⇒ `sanction_autre` non vide ;
- pas de dates hors `mise_a_pied`.

Index partiel `(travailleur_id, mise_a_pied_debut) WHERE sanction = 'mise_a_pied'` pour la paie.
Les lignes existantes restent `sanction = NULL` (pas de rattrapage).

## 4. Lettre de sanction — `lib/pdfSanction.js`

Même méthode que `genererPdfExplication` (HTML → `exporterPdf` : impression sur le web, expo-print + partage
sur téléphone). L'en-tête (logo, société, établissement), le bloc signature avec cachet et l'accusé de
réception sont **extraits** de `genererPdfExplication` dans des fonctions communes de `lib/pdfDocuments.js`,
pour que les deux lettres restent identiques.

Contenu : lieu et date ; destinataire (nom, poste, site) ; objet « Notification de sanction disciplinaire —
<libellé> » ; rappel : demande d'explication du <date d'envoi> pour « <motif> », réponse reçue le
<date de récupération> ; décision :
- avertissement / blâme : la sanction est versée au dossier, rappel qu'une récidive pourra entraîner une
  sanction plus lourde ;
- mise à pied : « du … au … inclus (N jours) », sans rémunération, reprise le lendemain du dernier jour ;
- licenciement pour faute : décision notifiée. **Modèle à faire relire par un juriste avant usage**
  (préavis, indemnités et formalités ne sont pas calculés par l'application) ;
- autre : le texte saisi.
Puis signature employeur + cachet de la marque, accusé de réception du salarié et des témoins.

Le texte reste général (« conformément au Code du travail et au règlement intérieur »), sans numéro
d'article inventé.

## 5. Retenue sur la paie

Fonction pure `joursMiseAPied(sanctions, travailleurId, mois)` dans `lib/sanctions.js` → `Set` des dates
AAAA-MM-JJ de mise à pied comprises dans le mois (une mise à pied à cheval sur deux mois est coupée).

- **État des restaurants** (`ligneEtat`, `lib/etatSalaire.js`) : nouveau paramètre `miseAPied` (Set).
  - Les jours de mise à pied sont retirés des **jours pointés** : jamais dus, même pointés (pointeuse POS,
    oubli du gérant).
  - Ils ne peuvent pas être « justifiés » par la RH et comptent dans `absences_non_justifiees`, donc le
    bulletin les retire (`calculerBulletin`, inchangé).
  - Nouveau champ `jours_mise_a_pied` sur la ligne (colonne ajoutée à `lignes_etat_salaire` par la même
    migration, défaut 0), affiché « dont N j de mise à pied ».
  - Ce que le gérant a déjà payé ces jours-là reste dans « déjà versé » et sort en « trop versé ».
- **Administration** (`ligneAdministration`) : les jours de mise à pied s'ajoutent aux absences retenues
  (sans les dupliquer avec une saisie RH du même jour).
- `preparerEtat` (`lib/paieDb.js`) charge les mises à pied du restaurant qui touchent le mois et les passe.
- Un état **déjà validé** ne change pas : il faut le rouvrir pour recalculer (comportement actuel).

## 6. Écran Présences (`app/presences.js`)

Pour un travailleur en mise à pied à la date du point : bandeau sur sa ligne
« 🚫 Mise à pied jusqu'au 07/12 — ce jour ne sera pas payé ». Le pointage reste possible (choix de
l'utilisateur) ; l'état de salaire retire le jour de toute façon.

## 7. Tests (`node:test`)

- `lib/sanctions.test.mjs` : `verifierSanction` (chaque sanction, dates manquantes, inversées, 9 jours,
  « Autre » vide), `libelleSanction`, `joursMiseAPied` (mois coupé, autre travailleur, autre sanction).
- `lib/etatSalaire.test.mjs` : jour pointé pendant une mise à pied non dû, compté en absence, non
  justifiable, `jours_mise_a_pied`.
- `lib/paieAdministration.test.mjs` : jours ajoutés aux retenues, sans doublon.

## Hors périmètre

Sanction sur les 41 anciennes demandes · sanction après une relance sans réponse · historique des
sanctions sur la fiche du travailleur · désactivation automatique après licenciement · calcul du préavis
et des indemnités de licenciement.
