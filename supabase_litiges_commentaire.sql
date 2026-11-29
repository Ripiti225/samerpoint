-- Commentaire facultatif sur un litige automatique (remboursement, temps
-- d'attente, tapé ±), écrit depuis l'écran Litiges (29/11/2026).
-- Colonne à part : le recalcul (fonction ingest-commandes-plateformes) réécrit
-- `notes` mais ne touche jamais `commentaire`. Rejouable sans risque.

ALTER TABLE litiges_glovo ADD COLUMN IF NOT EXISTS commentaire text;
ALTER TABLE litiges_yango ADD COLUMN IF NOT EXISTS commentaire text;

-- Photo facultative jointe au commentaire (une seule, URL du bucket photos).
ALTER TABLE litiges_glovo ADD COLUMN IF NOT EXISTS commentaire_photo text;
ALTER TABLE litiges_yango ADD COLUMN IF NOT EXISTS commentaire_photo text;
