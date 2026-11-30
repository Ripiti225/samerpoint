-- Ruptures de stock : produits à 0 depuis plus de 48 h dans l'inventaire
-- (29/11/2026). Affichées sur l'accueil manager / RH et en haut de Gestion du
-- stock. Conception : docs/superpowers/specs/2026-11-29-ruptures-stock-design.md
-- Rejouable sans risque.

-- Produits qu'un restaurant ne vend pas : jamais signalés en rupture
-- (bouton « Pas vendu ici » de Gestion du stock).
CREATE TABLE IF NOT EXISTS stock_produits_ignores (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  produit_id    text NOT NULL,
  produit_nom   text,
  cree_par_nom  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, produit_id)
);

ALTER TABLE stock_produits_ignores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stock_produits_ignores_tout ON stock_produits_ignores;
CREATE POLICY stock_produits_ignores_tout ON stock_produits_ignores FOR ALL USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON stock_produits_ignores TO anon, authenticated;

-- Une rupture : sur les inventaires VALIDÉS des `p_jours` derniers jours, le
-- produit a eu du stock (stock_reel > 0), puis tous les comptages suivants
-- sont à 0 (ou moins), et le premier de ces 0 date d'au moins `p_heures`.
-- Un produit jamais en stock sur la période n'est pas signalé (il n'est pas
-- vendu ici). L'heure d'un comptage = l'enregistrement de la ligne
-- d'inventaire (les lignes sont réécrites à chaque sauvegarde du shift).
CREATE OR REPLACE FUNCTION ruptures_stock(p_heures int DEFAULT 48, p_jours int DEFAULT 30)
RETURNS TABLE (
  restaurant_id uuid,
  produit_id    text,
  produit_nom   text,
  depuis        timestamptz,
  comptages     int
)
LANGUAGE sql
STABLE
AS $$
  WITH l AS (
    SELECT s.restaurant_id, l.produit_id, l.produit_nom, l.stock_reel, l.created_at
      FROM inventaire_lignes l
      JOIN inventaires_shifts s ON s.id = l.inventaire_id
     WHERE s.valide IS TRUE
       AND s.date >= current_date - p_jours
       AND l.stock_reel IS NOT NULL
  ), dernier_positif AS (
    SELECT restaurant_id, produit_id, max(created_at) AS t
      FROM l WHERE stock_reel > 0 GROUP BY 1, 2
  ), zeros AS (
    SELECT l.restaurant_id, l.produit_id, max(l.produit_nom) AS produit_nom,
           min(l.created_at) AS depuis, count(*)::int AS comptages
      FROM l JOIN dernier_positif p USING (restaurant_id, produit_id)
     WHERE l.created_at > p.t
     GROUP BY 1, 2
  )
  SELECT z.restaurant_id, z.produit_id, z.produit_nom, z.depuis, z.comptages
    FROM zeros z
   WHERE z.depuis <= now() - make_interval(hours => p_heures)
     AND NOT EXISTS (
       SELECT 1 FROM stock_produits_ignores i
        WHERE i.restaurant_id = z.restaurant_id AND i.produit_id = z.produit_id)
   ORDER BY z.depuis;
$$;

GRANT EXECUTE ON FUNCTION ruptures_stock(int, int) TO anon, authenticated;
