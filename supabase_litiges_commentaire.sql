-- Commentaire facultatif sur un litige automatique (remboursement, temps
-- d'attente, tapé ±), écrit depuis l'écran Litiges (29/11/2026).
-- Colonne à part : le recalcul (fonction ingest-commandes-plateformes) réécrit
-- `notes` mais ne touche jamais `commentaire`. Rejouable sans risque.

ALTER TABLE litiges_glovo ADD COLUMN IF NOT EXISTS commentaire text;
ALTER TABLE litiges_yango ADD COLUMN IF NOT EXISTS commentaire text;

-- Photo facultative jointe au commentaire (une seule, URL du bucket photos).
ALTER TABLE litiges_glovo ADD COLUMN IF NOT EXISTS commentaire_photo text;
ALTER TABLE litiges_yango ADD COLUMN IF NOT EXISTS commentaire_photo text;

-- Plusieurs photos (jusqu'à 5) : `commentaire_photos` porte la liste,
-- `commentaire_photo` garde la première (lignes d'avant la liste).
ALTER TABLE litiges_glovo ADD COLUMN IF NOT EXISTS commentaire_photos text[];
ALTER TABLE litiges_yango ADD COLUMN IF NOT EXISTS commentaire_photos text[];
UPDATE litiges_glovo SET commentaire_photos = ARRAY[commentaire_photo] WHERE commentaire_photo IS NOT NULL AND commentaire_photos IS NULL;
UPDATE litiges_yango SET commentaire_photos = ARRAY[commentaire_photo] WHERE commentaire_photo IS NOT NULL AND commentaire_photos IS NULL;

-- Photo hors ligne (pending-photo://…) remplacée par sa vraie URL dans les
-- listes : la fonction de supabase_photos_factures_multiples.sql, étendue.
CREATE OR REPLACE FUNCTION remplacer_jeton_photos_urls(p_jeton text, p_url text)
RETURNS void
LANGUAGE sql
AS $$
  UPDATE transactions_fournisseurs
     SET photos_urls = array_replace(photos_urls, p_jeton, p_url)
   WHERE photos_urls @> ARRAY[p_jeton];
  UPDATE historique_credit_fournisseurs
     SET photos_urls = array_replace(photos_urls, p_jeton, p_url)
   WHERE photos_urls @> ARRAY[p_jeton];
  UPDATE litiges_glovo
     SET commentaire_photos = array_replace(commentaire_photos, p_jeton, p_url)
   WHERE commentaire_photos @> ARRAY[p_jeton];
  UPDATE litiges_yango
     SET commentaire_photos = array_replace(commentaire_photos, p_jeton, p_url)
   WHERE commentaire_photos @> ARRAY[p_jeton];
$$;

GRANT EXECUTE ON FUNCTION remplacer_jeton_photos_urls(text, text) TO anon, authenticated;
