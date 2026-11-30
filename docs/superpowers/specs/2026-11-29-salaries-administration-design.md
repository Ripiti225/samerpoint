# Salariés de l'administration

Étape 2 de l'espace Administration (`2026-11-29-administration-design.md`). Décisions du 29/11/2026 (QCM) :

- ce sont des **travailleurs de l'Équipe** ;
- **pas de pointage** : on paie le mois entier, moins les absences ;
- l'**employeur** (la société des bulletins) est **choisi par personne** ;
- leur salaire est retiré **seulement du Résultat du groupe**.

Deux choix ont été faits sans l'utilisateur, à lui confirmer :

1. **Sans restaurant plutôt qu'un faux restaurant « Administration ».** Un restaurant de plus apparaîtrait dans une cinquantaine de listes (connexion, tableaux de bord, points…). Les salariés sont donc des travailleurs avec `restaurant_id` vide et `administration = true`.
2. **Le manager prépare et valide lui-même leur état de salaire.** L'espace est réservé au manager, et la RH préparerait sinon sa propre paie. La carte « 🏛️ Administration » de Salaires du mois n'est visible que du manager. Il la prépare, la corrige, puis la valide d'un coup.

## Calcul (`lib/paieAdministration.js`, testé)

- Jours payés = jours attendus (de l'embauche au départ, sans le jour de repos) moins les absences non payées saisies sur la ligne.
- Dû = salaire mensuel × jours payés ÷ jours ouvrés du mois complet. Une arrivée ou un départ en cours de mois est donc payé au prorata.
- Reste = dû moins les avances. Les éléments variables et les bulletins fonctionnent comme pour les restaurants, quand la fiche paie est complète. L'employeur de chaque bulletin est celui de la personne (Chez Samer par défaut).
- Exemple : en novembre 2026, 25 jours ouvrés (repos le dimanche). Pour 250 000 F par mois et 2 absences non payées, le dû est de 230 000 F.

## Où

- **Administration → Salariés** : ajout et modification (nom, poste, contrat, société employeur, salaire mensuel, embauche, téléphone). Deux liens : « Fiches dans l'Équipe » (identité, pièces, fiche paie, archivage) et « Salaires du mois ».
- **Équipe** : un filtre « 🏛️ Administration », visible du manager et de la RH (30/11 : la RH complète leurs fiches ; salaires et espace Administration restent au manager). Il n'y a ni présences ni paies de caisse pour ces salariés.
- **Salaires du mois** : la carte « 🏛️ Administration » (manager seul). Toucher une ligne permet d'ajouter des absences non payées et des avances.
- **Trésorerie → À payer → Salaires** : à la validation, le dû « Administration » (`libelle = 'Salaires administration'`, sans restaurant) peut se détailler et se payer travailleur par travailleur, comme celui d'un restaurant.
- **Résultat** : `lib/chargesMois.js` nomme la ligne « Salaires administration (mois) ». Comme elle n'a pas de restaurant, elle ne compte que dans le Résultat du groupe (`estChargeGroupe`).

## Limites connues

- **CNPS et ITS** de l'administration : elles ne sont posées sur aucune fiche administrative, car il n'y en a pas pour le groupe. Un avertissement le rappelle à la validation. Elles se suivent dans Administration → Déclarations.
- Le compteur « fiches paie incomplètes » de la tuile Salaires ne compte pas encore ces salariés.

## Correctif au passage

La validation d'un état de salaire créait le dû Trésorerie **sans date limite**. Ce dû ne comptait alors dans aucun résultat net, et personne ne l'avait vu car aucun état n'était encore validé. La date limite suit désormais le jour réglé pour les salaires dans la Trésorerie.

## Fichiers

`supabase_salaries_administration.sql` (**à passer après** `supabase_administration.sql`), `lib/paieAdministration.js` (+ tests), `lib/paieDb.js`, `app/salaires.js`, `components/salaires/DetailEtat.js`, `components/salaires/FeuilleLigne.js`, `lib/equipeDb.js`, `app/equipe.js`, `components/administration/OngletSalaries.js`, `lib/administrationDb.js`, `lib/salairesTravailleursDb.js`, `components/tresorerie/du.js`, `components/tresorerie/salairesTravailleurs.js`, `lib/chargesMois.js`.
