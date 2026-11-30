# Salaires à payer, travailleur par travailleur

Demandé le 29/11/2026 : « Dans Salaires à payer, je veux pouvoir détailler le salaire de chaque restaurant. Par exemple, j'appuie sur Palmeraie : il y a le nom de tous ceux qui y sont avec leur montant ; je peux choisir des travailleurs à payer et faire patienter d'autres. »

Décisions (QCM du 29/11) : ceux qui patientent **restent dus**, à payer plus tard (le dû du restaurant baisse du montant payé). Le **paiement partiel** est possible : le montant de chaque travailleur coché reste modifiable.

## Constat du 29/11

Aucun état de salaire n'est encore validé : six brouillons seulement, tous à 0 ou presque. Les dus « Salaires » de la Trésorerie sont saisis à la main par restaurant (septembre et octobre). Par exemple, Palmeraie d'octobre : 214 000 F, rien de payé ; KMS d'octobre : 486 500 F, dont 200 000 F payés. Le détail doit donc fonctionner **avec ou sans état de salaire**.

## Fonctionnement

Dans Trésorerie → À payer → Salaires, toucher un restaurant ouvre sa fiche. Une nouvelle section « Par travailleur » y apparaît :

- **Pas encore détaillé** : le bouton « Détailler par travailleur » liste l'équipe active du restaurant, chacun avec son montant du mois précédent s'il existe, sinon vide. On peut ajouter quelqu'un de l'équipe ou une personne hors équipe. Le total doit égaler les salaires à verser, c'est-à-dire le dû moins la retenue sur litiges. Sinon, on corrige les montants, ou on « met les salaires à X F », ce qui modifie le dû du restaurant.
- **État de salaire validé** : son détail (le reste à payer de chacun) devient automatiquement celui du dû. La réouverture de l'état le retire. Si le dû a déjà des paiements répartis, on ne touche à rien et un avertissement s'affiche.
- **Liste** : chaque travailleur avec son montant et son état (payé, payé en partie, en attente). On coche ceux qu'on paie ; le montant proposé est tout son reste, modifiable. Le bouton « Payer N travailleurs · X F » demande ensuite la source (BACI, SIB, Espèces), la date et une note. Cela crée **un seul versement** dans la Trésorerie, avec sa sortie de banque, plus la part de chacun.
- **Argent versé avant le détail** (les 200 000 F de KMS, par exemple) : il est signalé comme « attribué à personne ». On coche les bénéficiaires, puis « Déjà payés avant » enregistre la répartition sans faire sortir d'argent.
- Annuler un versement dans la fiche annule aussi sa répartition (déclencheur en base).
- Quand le dû est détaillé, l'ancien bouton « Payer » global disparaît de la fiche : on paie depuis la liste.

Droits : la RH et le propriétaire détaillent (droit `saisir_salaires`). Seul le propriétaire paie (droit `payer`). Les autres managers consultent.

## Technique

- `supabase_salaires_par_travailleur.sql` (**à passer par l'utilisateur**) : tables `salaires_du_lignes` (ce que chacun doit recevoir) et `salaires_paiements_lignes` (part de chaque versement, `groupe` NULL = versé avant le détail) ; fonctions `tresorerie_payer_salaires` (tout ou rien : contrôle des restes, puis `tresorerie_payer`, puis les parts) et `salaires_repartir_deja_paye` ; déclencheur `salaires_paiement_supprime`.
- `lib/salairesTravailleurs.js` (pur, testé : `lib/salairesTravailleurs.test.mjs`), `lib/salairesTravailleursDb.js`.
- `components/tresorerie/salairesTravailleurs.js`, branché dans `FeuilleDetail` (`components/tresorerie/du.js`). La fiche relit désormais le dû à jour après un rechargement.
- `lib/paieDb.js` : `validerEtat` écrit le détail, `rouvrirEtat` le retire.

Le résultat net ne change pas : les salaires restent une charge au mois de leur date limite, payés ou non.
