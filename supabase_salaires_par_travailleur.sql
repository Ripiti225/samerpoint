-- Salaires à payer, travailleur par travailleur (29/11/2026).
-- Trésorerie → À payer → Salaires : toucher un restaurant montre chaque
-- travailleur et son montant ; on coche ceux qu'on paie (montant modifiable),
-- les autres restent dus « en attente ».
-- Conception : docs/superpowers/specs/2026-11-29-salaires-par-travailleur-design.md
-- Rejouable sans risque.

-- Ce que chaque travailleur doit recevoir dans un dû « Salaires » (restaurant,
-- mois). Rempli par la validation de l'état de salaire (source 'etat') ou à la
-- main (source 'saisie').
CREATE TABLE IF NOT EXISTS salaires_du_lignes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  du_id          uuid NOT NULL REFERENCES tresorerie_dus(id) ON DELETE CASCADE,
  travailleur_id uuid REFERENCES travailleurs(id) ON DELETE SET NULL,
  nom            text NOT NULL,
  poste          text,
  montant        bigint NOT NULL CHECK (montant >= 0),
  source         text NOT NULL DEFAULT 'saisie' CHECK (source IN ('saisie', 'etat')),
  etat_id        uuid REFERENCES etats_salaire(id) ON DELETE SET NULL,
  cree_par_nom   text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS salaires_du_lignes_du ON salaires_du_lignes(du_id);
CREATE UNIQUE INDEX IF NOT EXISTS salaires_du_lignes_travailleur ON salaires_du_lignes(du_id, travailleur_id) WHERE travailleur_id IS NOT NULL;

-- Part de chaque paiement revenant à chaque travailleur. `groupe` = le
-- versement (tresorerie_paiements.groupe) ; NULL = payé avant le détail
-- (versement plus ancien, réparti après coup).
CREATE TABLE IF NOT EXISTS salaires_paiements_lignes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  du_id        uuid NOT NULL REFERENCES tresorerie_dus(id) ON DELETE CASCADE,
  ligne_id     uuid NOT NULL REFERENCES salaires_du_lignes(id) ON DELETE CASCADE,
  groupe       uuid,
  montant      bigint NOT NULL CHECK (montant > 0),
  cree_par_nom text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS salaires_paiements_lignes_du ON salaires_paiements_lignes(du_id);
CREATE INDEX IF NOT EXISTS salaires_paiements_lignes_groupe ON salaires_paiements_lignes(groupe);

ALTER TABLE salaires_du_lignes ENABLE ROW LEVEL SECURITY;
ALTER TABLE salaires_paiements_lignes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS salaires_du_lignes_tout ON salaires_du_lignes;
CREATE POLICY salaires_du_lignes_tout ON salaires_du_lignes FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS salaires_paiements_lignes_tout ON salaires_paiements_lignes;
CREATE POLICY salaires_paiements_lignes_tout ON salaires_paiements_lignes FOR ALL USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON salaires_du_lignes, salaires_paiements_lignes TO anon, authenticated;

-- Un versement annulé (tresorerie_annuler_paiement, suppression du dû…) emporte
-- sa répartition par travailleur.
CREATE OR REPLACE FUNCTION salaires_paiement_supprime() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM salaires_paiements_lignes WHERE groupe = OLD.groupe;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS salaires_paiement_supprime ON tresorerie_paiements;
CREATE TRIGGER salaires_paiement_supprime AFTER DELETE ON tresorerie_paiements
  FOR EACH ROW EXECUTE FUNCTION salaires_paiement_supprime();

-- Reste d'un travailleur = son montant − ce qui lui a déjà été réparti.
CREATE OR REPLACE FUNCTION salaires_reste_ligne(p_ligne uuid) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT l.montant - coalesce((SELECT sum(a.montant) FROM salaires_paiements_lignes a WHERE a.ligne_id = l.id), 0)
    FROM salaires_du_lignes l WHERE l.id = p_ligne;
$$;

-- Vérifie une sélection [{ligne_id, montant}] pour un dû ; renvoie le total.
CREATE OR REPLACE FUNCTION salaires_verifier_selection(p_du uuid, p_lignes jsonb) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
  x jsonb;
  v_total bigint := 0;
  v_montant bigint;
  v_reste bigint;
BEGIN
  IF jsonb_typeof(p_lignes) <> 'array' OR jsonb_array_length(p_lignes) = 0 THEN
    RAISE EXCEPTION 'Cochez au moins un travailleur.';
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_lignes) LOOP
    v_montant := (x->>'montant')::bigint;
    IF v_montant IS NULL OR v_montant <= 0 THEN
      RAISE EXCEPTION 'Un montant est vide ou nul.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM salaires_du_lignes WHERE id = (x->>'ligne_id')::uuid AND du_id = p_du) THEN
      RAISE EXCEPTION 'Un travailleur ne fait pas partie de ces salaires.';
    END IF;
    v_reste := salaires_reste_ligne((x->>'ligne_id')::uuid);
    IF v_montant > v_reste THEN
      RAISE EXCEPTION 'Montant trop élevé pour un travailleur : il ne lui reste que % F.', v_reste;
    END IF;
    v_total := v_total + v_montant;
  END LOOP;
  RETURN v_total;
END $$;

-- Paie une sélection de travailleurs : UN versement Trésorerie sur le dû (même
-- banque, même reçu) + la part de chacun. Tout ou rien.
CREATE OR REPLACE FUNCTION tresorerie_payer_salaires(
  p_du        uuid,
  p_lignes    jsonb,
  p_source    text,
  p_compte_id uuid,
  p_date      date,
  p_libelle   text,
  p_photo_url text,
  p_user_id   text,
  p_user_nom  text,
  p_note      text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_total  bigint;
  v_reste  bigint;
  v_groupe uuid;
BEGIN
  v_total := salaires_verifier_selection(p_du, p_lignes);
  SELECT d.montant_du - coalesce(d.retenue_litiges, 0)
         - coalesce((SELECT sum(p.montant) FROM tresorerie_paiements p WHERE p.du_id = d.id), 0)
    INTO v_reste FROM tresorerie_dus d WHERE d.id = p_du;
  IF v_reste IS NULL THEN RAISE EXCEPTION 'Ces salaires n''existent plus.'; END IF;
  IF v_total > v_reste THEN
    RAISE EXCEPTION 'Il ne reste que % F à payer sur ces salaires.', v_reste;
  END IF;

  v_groupe := tresorerie_payer(
    jsonb_build_array(jsonb_build_object('du_id', p_du, 'montant', v_total)),
    p_source, p_compte_id, p_date, p_libelle, p_photo_url, p_user_id, p_user_nom, p_note);

  INSERT INTO salaires_paiements_lignes (du_id, ligne_id, groupe, montant, cree_par_nom)
  SELECT p_du, (x->>'ligne_id')::uuid, v_groupe, (x->>'montant')::bigint, p_user_nom
    FROM jsonb_array_elements(p_lignes) x;
  RETURN v_groupe;
END $$;

-- Répartit un argent déjà versé avant le détail (paiements du dû pas encore
-- attribués à un travailleur), sans nouveau versement.
CREATE OR REPLACE FUNCTION salaires_repartir_deja_paye(p_du uuid, p_lignes jsonb, p_user_nom text)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_total bigint;
  v_libre bigint;
BEGIN
  v_total := salaires_verifier_selection(p_du, p_lignes);
  SELECT coalesce((SELECT sum(montant) FROM tresorerie_paiements WHERE du_id = p_du), 0)
       - coalesce((SELECT sum(montant) FROM salaires_paiements_lignes WHERE du_id = p_du), 0)
    INTO v_libre;
  IF v_total > v_libre THEN
    RAISE EXCEPTION 'Il ne reste que % F déjà payés à répartir.', v_libre;
  END IF;
  INSERT INTO salaires_paiements_lignes (du_id, ligne_id, groupe, montant, cree_par_nom)
  SELECT p_du, (x->>'ligne_id')::uuid, NULL, (x->>'montant')::bigint, p_user_nom
    FROM jsonb_array_elements(p_lignes) x;
END $$;

GRANT EXECUTE ON FUNCTION salaires_reste_ligne(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION salaires_verifier_selection(uuid, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION tresorerie_payer_salaires(uuid, jsonb, text, uuid, date, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION salaires_repartir_deja_paye(uuid, jsonb, text) TO anon, authenticated;
