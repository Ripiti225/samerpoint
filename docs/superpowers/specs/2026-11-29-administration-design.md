# Espace Administration

Demandé le 29/11/2026 : « On va créer une administration dans laquelle on va mettre toutes les infos de l'administration. » Décisions prises par QCM le même soir ; l'utilisateur était absent pendant la réalisation.

## Décisions

- **Accès : manager seul.** La direction a le même accès : le patron utilise le rôle manager et il n'existe aucun compte directeur. La tuile 🏛️ Administration est marquée `managerSeul` : elle n'apparaît jamais dans Paramètres → Rôles et accès, et une config qui la contiendrait l'ignore. L'écran refuse aussi tout autre rôle.
- **Contenu** : identité des sociétés, documents officiels, contacts des administrations, calendrier des déclarations, véhicules et motos, contrôles et litiges, contrats et abonnements, contrats partenaires, documents communs du groupe (DISA et déclarations CNPS déposées, statuts…).
- **Rappels** : dans le calendrier des Événements (nouveau filtre « 🏛️ Administration ») et par **notification** au manager. Les expirations sont signalées à J-30, J-7 et le jour même ; les déclarations pas encore faites, à J-7 et le jour même.
- **Déclarations pré-remplies** avec les dates habituelles en Côte d'Ivoire, toutes marquées « à confirmer par le comptable » et modifiables : CNPS mensuelle (le 15), impôts sur salaires (le 15), TVA (le 15, à confirmer : 10, 15 ou 20 selon l'activité), DISA (31 janvier), déclaration annuelle des salaires (30 avril), états financiers (30 juin), patente (31 mars, date à demander).
- **Salariés de l'administration** : ce sont des travailleurs de l'Équipe. Leur salaire est celui du mois entier, moins les absences (pas de pointage). L'employeur est choisi pour chaque personne. Leur salaire est déduit **seulement du Résultat du groupe**. Voir la section Étape 2.

## Écran `app/administration.js`

Onglets :

- **À venir** : expirations à moins de 60 jours et déclarations à moins de 15 jours. Toucher une ligne ouvre l'onglet concerné.
- **Sociétés** : Chez Samer, Al Kayan, À la Braise.
- **Déclarations**.
- **Documents**, **Contrats**, **Partenaires**, **Véhicules**, **Contrôles**, **Groupe**.
- **Contacts**.

- **Sociétés** : la fiche employeur (`employeurs_paie`), complétée par le RCCM, la forme juridique, le capital, la date de création, le régime fiscal, le centre des impôts, l'activité, l'e-mail, la banque, le RIB et une note. C'est la même source que l'en-tête des bulletins.
- **Dossiers** (`admin_elements`, un `type` par onglet) : un titre, une société ou tout le groupe, un restaurant facultatif, puis les champs propres au type. Chaque dossier a son état (en cours ou terminé ; ouvert ou clos pour un contrôle), une note, et jusqu'à 10 pièces jointes (photo dans le bucket `photos`, PDF dans `documents-pdf`, comme l'écran Documents). Une pastille indique Expiré, Bientôt (≤ 30 jours) ou À jour. Un véhicule surveille trois dates : assurance, visite technique et vignette.
- **Déclarations** (`admin_echeances` + `admin_echeances_faites`) : ce qui est à faire (en retard ou dans les 45 jours), avec une case par société. Toucher « Chez Samer » note la déclaration comme faite pour cette société ; toucher à nouveau annule. Une déclaration ajoutée ne réclame pas les mois antérieurs à son ajout. En bas, la liste complète, modifiable (désactivable plutôt que supprimée).
- **Contacts** (`admin_contacts`) : toucher le numéro appelle, toucher l'e-mail ouvre un message.

## Notifications

La fonction `supabase/functions/rappels-administration` est appelée chaque jour à 8 h par `supabase_rappels_administration_cron.sql`. Elle envoie un seul message par jour, qui regroupe les rappels, à chaque manager et directeur actif : Android, iPhone et notification dans l'app. Chaque rappel ne part qu'une fois (`admin_rappels_envoyes`). Le mode `{ "essai": true, "date": "…" }` calcule sans rien envoyer.

## Fichiers

- `supabase_administration.sql` (**à passer**), puis le déploiement de `rappels-administration`, puis `supabase_rappels_administration_cron.sql` (**à passer en dernier**).
- `lib/administration.js` (pur, testé dans `lib/administration.test.mjs`), `lib/administrationDb.js`.
- `components/administration/*` : `OngletAVenir`, `OngletSocietes`, `OngletDeclarations`, `OngletDossiers` + `FeuilleDossier`, `OngletContacts`, `Fichiers`.
- Calendrier : `lib/calendrierDates.js` (droit `administration`, lignes de famille `administration`), `lib/evenementsDb.js` (lecture, ignorée sans erreur tant que la migration n'est pas passée), `app/evenements.js`, `components/evenements/LigneDate.js`.
- Accueil : tuile `administration` (`lib/menus.js`), dans le groupe Administration de l'accueil (`lib/groupesAccueil.js`).

## Étape 2 : salariés de l'administration

Voir `docs/superpowers/specs/2026-11-29-salaries-administration-design.md`.
