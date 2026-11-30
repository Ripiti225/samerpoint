-- Salariés de l'administration (29/11/2026) : RH, comptable, vérificateurs,
-- chauffeur… Ce sont des travailleurs de l'Équipe SANS restaurant
-- (administration = true). Pas de pointage : mois entier moins les absences
-- non payées. Employeur (société des bulletins) choisi par personne. Leur dû
-- « Salaires administration » n'a pas de restaurant : il ne pèse que sur le
-- Résultat du groupe. À passer APRÈS supabase_administration.sql.
-- Conception : docs/superpowers/specs/2026-11-29-salaries-administration-design.md
-- Rejouable sans risque.

ALTER TABLE travailleurs ADD COLUMN IF NOT EXISTS administration boolean NOT NULL DEFAULT false;
ALTER TABLE travailleurs ADD COLUMN IF NOT EXISTS employeur_marque text;
ALTER TABLE travailleurs ADD COLUMN IF NOT EXISTS salaire_mensuel bigint;
DO $$ BEGIN
  ALTER TABLE travailleurs ADD CONSTRAINT travailleurs_employeur_marque_check
    CHECK (employeur_marque IS NULL OR employeur_marque IN ('samer', 'alkayan', 'alabraise'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS travailleurs_administration ON travailleurs(administration) WHERE administration;

-- Un état de salaire « Administration » par mois, sans restaurant.
ALTER TABLE etats_salaire ALTER COLUMN restaurant_id DROP NOT NULL;
ALTER TABLE etats_salaire ADD COLUMN IF NOT EXISTS administration boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  ALTER TABLE etats_salaire ADD CONSTRAINT etats_salaire_restaurant_ou_administration
    CHECK (administration OR restaurant_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS etats_salaire_administration_mois ON etats_salaire(mois) WHERE administration;

-- Absences non payées d'un salarié de l'administration : [{ date, motif }].
ALTER TABLE lignes_etat_salaire ADD COLUMN IF NOT EXISTS absences_retenues jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Le dû « Salaires administration » n'a pas de restaurant : la contrainte
-- du_mensuel_complet (supabase_tresorerie_charges.sql) l'exigeait pour toutes
-- les charges en série. On l'assouplit pour les seuls salaires ; le mois reste
-- obligatoire partout.
ALTER TABLE tresorerie_dus DROP CONSTRAINT IF EXISTS du_mensuel_complet;
ALTER TABLE tresorerie_dus ADD CONSTRAINT du_mensuel_complet CHECK (
  categorie NOT IN ('loyer', 'salaire', 'cnps', 'impot', 'its', 'tee', 'bail')
  OR (mois IS NOT NULL AND (restaurant_id IS NOT NULL OR categorie = 'salaire'))
);

-- Un seul dû « Salaires administration » par mois (l'index existant
-- uniq_treso_du_mensuel ne joue pas quand restaurant_id est vide).
CREATE UNIQUE INDEX IF NOT EXISTS uniq_treso_du_salaire_administration
  ON tresorerie_dus(mois) WHERE categorie = 'salaire' AND restaurant_id IS NULL;
