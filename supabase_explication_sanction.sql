-- =====================================================================
--  SANCTION ET PHOTO À LA RÉPONSE RÉCUPÉRÉE (04/12/2026)
--  Spéc : docs/superpowers/specs/2026-12-04-explication-sanction-design.md
--  Rejouable. À exécuter dans le SQL Editor Supabase (Samtrackly).
-- =====================================================================

ALTER TABLE public.demandes_explication
  ADD COLUMN IF NOT EXISTS sanction text,
  ADD COLUMN IF NOT EXISTS sanction_autre text,
  ADD COLUMN IF NOT EXISTS mise_a_pied_debut date,
  ADD COLUMN IF NOT EXISTS mise_a_pied_fin date,
  ADD COLUMN IF NOT EXISTS sanction_par_nom text,
  ADD COLUMN IF NOT EXISTS sanction_at timestamptz,
  ADD COLUMN IF NOT EXISTS reponse_photo_url text;

ALTER TABLE public.demandes_explication DROP CONSTRAINT IF EXISTS demandes_explication_sanction_valide;
ALTER TABLE public.demandes_explication ADD CONSTRAINT demandes_explication_sanction_valide CHECK (
  sanction IS NULL OR sanction IN ('aucune', 'avertissement', 'blame', 'mise_a_pied', 'licenciement', 'autre')
);

-- Mise à pied : deux dates, dans l'ordre, 8 jours au plus. Aucune date pour les autres sanctions.
ALTER TABLE public.demandes_explication DROP CONSTRAINT IF EXISTS demandes_explication_mise_a_pied_dates;
ALTER TABLE public.demandes_explication ADD CONSTRAINT demandes_explication_mise_a_pied_dates CHECK (
  CASE WHEN sanction = 'mise_a_pied'
    THEN mise_a_pied_debut IS NOT NULL AND mise_a_pied_fin IS NOT NULL
         AND mise_a_pied_fin >= mise_a_pied_debut AND mise_a_pied_fin - mise_a_pied_debut <= 7
    ELSE mise_a_pied_debut IS NULL AND mise_a_pied_fin IS NULL
  END
);

ALTER TABLE public.demandes_explication DROP CONSTRAINT IF EXISTS demandes_explication_sanction_autre;
ALTER TABLE public.demandes_explication ADD CONSTRAINT demandes_explication_sanction_autre CHECK (
  sanction IS DISTINCT FROM 'autre' OR length(btrim(coalesce(sanction_autre, ''))) > 0
);

CREATE INDEX IF NOT EXISTS idx_explication_mise_a_pied
  ON public.demandes_explication (travailleur_id, mise_a_pied_debut)
  WHERE sanction = 'mise_a_pied';

-- Jours de mise à pied affichés sur la ligne d'état de salaire.
ALTER TABLE public.lignes_etat_salaire
  ADD COLUMN IF NOT EXISTS jours_mise_a_pied integer NOT NULL DEFAULT 0;

-- Contrôle : 7 colonnes sur les demandes + 1 sur les lignes d'état.
SELECT table_name, column_name FROM information_schema.columns
 WHERE (table_name = 'demandes_explication' AND column_name IN
        ('sanction','sanction_autre','mise_a_pied_debut','mise_a_pied_fin','sanction_par_nom','sanction_at','reponse_photo_url'))
    OR (table_name = 'lignes_etat_salaire' AND column_name = 'jours_mise_a_pied')
 ORDER BY 1, 2;
