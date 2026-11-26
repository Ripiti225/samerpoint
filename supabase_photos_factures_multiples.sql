-- Plusieurs photos par facture fournisseur (Déductions gérant, jusqu'à 5).
-- `photo_url` garde la première photo (tous les anciens écrans continuent de
-- la lire) ; `photos_urls` porte la liste complète. Colonnes facultatives :
-- les lignes existantes restent à NULL et se lisent par `photo_url`.

ALTER TABLE transactions_fournisseurs
  ADD COLUMN IF NOT EXISTS photos_urls text[];

ALTER TABLE historique_credit_fournisseurs
  ADD COLUMN IF NOT EXISTS photos_urls text[];

-- Remplace un jeton de photo hors ligne (pending-photo://…) par sa vraie URL
-- dans les listes : appelé par lib/photoQueue.js au retour du réseau.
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
$$;

GRANT EXECUTE ON FUNCTION remplacer_jeton_photos_urls(text, text) TO anon, authenticated;
