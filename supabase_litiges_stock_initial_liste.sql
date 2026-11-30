-- =====================================================================
--  LITIGES DE STOCK INITIAL VISIBLES D'UN JOUR SUR L'AUTRE (30/11/2026)
--  Spéc : docs/superpowers/specs/2026-11-30-litiges-stock-initial-verification-design.md
--
--  Le comptage du soir appartient au point de la veille ; la correction de la
--  caissière du matin arrive le lendemain. Ce script :
--  1. _montants_correction_stock : les deux montants possibles d'un litige,
--     partagés entre la fonction par point et la liste par restaurant.
--  2. corrections_stock_initial_du_point renvoie aussi statut_pos (libellés).
--  3. litiges_stock_initial_a_decider : tous les litiges en attente d'un
--     restaurant, avec les points du soir et du matin.
--  4. Notification (app + Web Push + Expo) quand un litige en attente arrive
--     sur un point déjà vérifié. Une erreur d'envoi ne bloque jamais le pont.
--
--  Aucun changement au calcul des montants ni aux décisions.
--  Prérequis : supabase_correction_stock_initial.sql. Rejouable.
--  À exécuter dans le SQL Editor Supabase (Samtrackly).
-- =====================================================================

-- 1. Montants ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._montants_correction_stock(c public.corrections_stock_initial)
RETURNS TABLE (sortant_arrive boolean, montant_si_valide numeric, montant_si_annule numeric)
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE
  v_sortant public.inventaire_lignes%ROWTYPE;
  v_place   public.inventaire_lignes%ROWTYPE;
BEGIN
  SELECT * INTO v_sortant FROM public.inventaire_lignes l
   WHERE l.id = public._id_ligne_de_service(c.pos_service_sortant_id, c.produit_id);
  SELECT * INTO v_place FROM public.inventaire_lignes l
   WHERE l.id = public._id_ligne_de_service(c.pos_service_place_id, c.produit_id);

  sortant_arrive := v_sortant.id IS NOT NULL AND v_sortant.stock_reel IS NOT NULL;
  montant_si_valide := CASE WHEN sortant_arrive THEN public._montant_correction_stock(
    v_sortant,
    COALESCE(v_sortant.ecart, 0) + (c.stock_corrige - v_sortant.stock_reel),
    c.prix
  ) END;
  montant_si_annule := CASE WHEN v_place.id IS NOT NULL THEN public._montant_correction_stock(
    v_place,
    COALESCE(v_place.ecart, 0) - (c.stock_reporte - c.stock_corrige),
    c.prix
  ) END;
  RETURN NEXT;
END;
$$;

-- 2. Par point, avec statut_pos (le type de retour change : DROP puis CREATE) --
DROP FUNCTION IF EXISTS public.corrections_stock_initial_du_point(uuid);
CREATE FUNCTION public.corrections_stock_initial_du_point(p_point_id uuid)
RETURNS TABLE (
  id uuid,
  produit_nom text,
  stock_reporte numeric,
  stock_corrige numeric,
  explication text,
  statut text,
  shift_intermediaire_debloque boolean,
  caissier_place_nom text,
  caissier_sortant_nom text,
  saisi_par_nom text,
  sortant_arrive boolean,
  montant_si_valide numeric,
  montant_si_annule numeric,
  nouveau_montant numeric,
  decide_par text,
  statut_pos text
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT k.id, k.produit_nom, k.stock_reporte, k.stock_corrige, k.explication, k.statut,
         k.shift_intermediaire_debloque, k.caissier_place_nom, k.caissier_sortant_nom, k.saisi_par_nom,
         m.sortant_arrive, m.montant_si_valide, m.montant_si_annule,
         k.nouveau_montant, k.decide_par, k.statut_pos
    FROM public.corrections_stock_initial k
    CROSS JOIN LATERAL public._montants_correction_stock(k) m
   WHERE EXISTS (
     SELECT 1 FROM public.inventaires_shifts s
      WHERE s.point_id = p_point_id
        AND s.pos_service_id IN (k.pos_service_place_id, k.pos_service_sortant_id)
   )
   ORDER BY k.created_at;
$$;

-- 3. Liste par restaurant -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.litiges_stock_initial_a_decider(p_restaurant_id uuid)
RETURNS TABLE (
  id uuid,
  produit_nom text,
  stock_reporte numeric,
  stock_corrige numeric,
  explication text,
  statut text,
  statut_pos text,
  shift_intermediaire_debloque boolean,
  caissier_place_nom text,
  caissier_sortant_nom text,
  saisi_par_nom text,
  sortant_arrive boolean,
  montant_si_valide numeric,
  montant_si_annule numeric,
  nouveau_montant numeric,
  decide_par text,
  point_sortant_id uuid,
  date_sortant date,
  point_sortant_verifie boolean,
  point_place_id uuid,
  date_place date
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT k.id, k.produit_nom, k.stock_reporte, k.stock_corrige, k.explication, k.statut, k.statut_pos,
         k.shift_intermediaire_debloque, k.caissier_place_nom, k.caissier_sortant_nom, k.saisi_par_nom,
         m.sortant_arrive, m.montant_si_valide, m.montant_si_annule,
         k.nouveau_montant, k.decide_par,
         ps.id, ps.date, ps.verifie, pp.id, pp.date
    FROM public.corrections_stock_initial k
    CROSS JOIN LATERAL public._montants_correction_stock(k) m
    LEFT JOIN public.inventaires_shifts ss ON ss.pos_service_id = k.pos_service_sortant_id
    LEFT JOIN public.points ps ON ps.id = ss.point_id
    LEFT JOIN public.inventaires_shifts sp ON sp.pos_service_id = k.pos_service_place_id
    LEFT JOIN public.points pp ON pp.id = sp.point_id
   WHERE k.restaurant_id = p_restaurant_id
     AND k.statut = 'en_attente'
   ORDER BY k.created_at;
$$;

-- 4. Notification ---------------------------------------------------------------
-- Seulement pour un litige en attente dont le point du soir (ou du matin) est
-- déjà vérifié. pg_net n'envoie qu'au COMMIT : rien ne part si la transmission
-- échoue. Toute erreur est avalée en WARNING pour ne jamais bloquer le pont.
CREATE OR REPLACE FUNCTION public._notifier_litige_point_verifie(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c         public.corrections_stock_initial%ROWTYPE;
  v_point   public.points%ROWTYPE;
  v_resto   text;
  v_montant numeric;
  v_titre   text := 'Litige de stock sur un point vérifié';
  v_message text;
  v_params  jsonb;
  v_expo    jsonb;
BEGIN
  SELECT * INTO c FROM public.corrections_stock_initial WHERE id = p_id;
  IF NOT FOUND OR c.statut <> 'en_attente' THEN
    RETURN;
  END IF;

  SELECT p.* INTO v_point
    FROM public.points p
    JOIN public.inventaires_shifts s ON s.point_id = p.id
   WHERE s.pos_service_id IN (c.pos_service_sortant_id, c.pos_service_place_id)
     AND p.verifie
   ORDER BY p.date
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT BTRIM(nom) INTO v_resto FROM public.restaurants WHERE id = c.restaurant_id;
  SELECT m.montant_si_valide INTO v_montant FROM public._montants_correction_stock(c) m;

  v_message := format(
    '%s — point du %s déjà vérifié : %s, noté %s le soir, trouvé %s le matin%s. À décider dans Vérification.',
    COALESCE(v_resto, 'Restaurant'),
    to_char(v_point.date, 'DD/MM'),
    c.produit_nom,
    trim_scale(c.stock_reporte),
    trim_scale(c.stock_corrige),
    CASE WHEN COALESCE(v_montant, 0) > 0 THEN format(' (%s F)', ROUND(v_montant)) ELSE '' END
  );
  v_params := jsonb_build_object('screen', 'verification', 'restaurant_id', c.restaurant_id, 'point_id', v_point.id);

  INSERT INTO public.notifications (type, titre, message, restaurant_id, cible_role, screen, params)
  VALUES ('litige_stock_point_verifie', v_titre, v_message, c.restaurant_id,
          ARRAY['manager', 'directeur'], 'verification', v_params);

  -- Web Push (iPhone / navigateur). Même appel que supabase_alertes_stock_cron.sql.
  PERFORM net.http_post(
    url := 'https://wlwotzxnzowbkbfcpnyi.supabase.co/functions/v1/send-web-push',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indsd290enhuem93YmtiZmNwbnlpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NjQ1OTEsImV4cCI6MjA5MTQ0MDU5MX0.nioXBAKA05_zRIyTpJmV_d4JY5mCYueOt5cKIlL-NNk"}'::jsonb,
    body := jsonb_build_object(
      'type', 'litige_stock_point_verifie', 'titre', v_titre, 'message', v_message,
      'restaurant_id', c.restaurant_id, 'cible_role', ARRAY['manager', 'directeur'],
      'screen', 'verification', 'params', v_params
    ),
    timeout_milliseconds := 10000
  );

  -- Expo push (application installée).
  SELECT jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', v_titre, 'body', v_message,
           'sound', 'default', 'channelId', 'default', 'data', v_params))
    INTO v_expo
    FROM public.admin_push_tokens t
    JOIN public.utilisateurs u ON u.id = t.user_id
   WHERE u.role IN ('manager', 'directeur') AND u.actif;
  IF v_expo IS NOT NULL THEN
    PERFORM net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      body := v_expo,
      timeout_milliseconds := 10000
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Notification litige stock % non envoyée : %', p_id, SQLERRM;
END;
$$;

-- 5. Transmission par le pont : identique à supabase_correction_stock_initial.sql,
--    plus l'appel à la notification en fin de fonction.
CREATE OR REPLACE FUNCTION public.transmettre_correction_stock_initial(p_correction jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c       public.corrections_stock_initial%ROWTYPE;
  v_id      uuid;
  v_present boolean;
  v_statut  text;
  v_ancien  numeric;
  v_nouveau numeric;
  v_reel    numeric;
BEGIN
  INSERT INTO public.corrections_stock_initial (
    pos_correction_id, restaurant_id, pos_service_place_id, pos_service_sortant_id,
    produit_id, produit_nom, prix, stock_reporte, stock_corrige, explication, statut_pos,
    statut, shift_intermediaire_debloque, caissier_place_nom, caissier_sortant_nom, saisi_par_nom
  ) VALUES (
    (p_correction->>'pos_correction_id')::uuid,
    (p_correction->>'restaurant_id')::uuid,
    (p_correction->>'pos_service_place_id')::uuid,
    (p_correction->>'pos_service_sortant_id')::uuid,
    p_correction->>'produit_id',
    p_correction->>'produit_nom',
    (p_correction->>'prix')::numeric,
    (p_correction->>'stock_reporte')::numeric,
    (p_correction->>'stock_corrige')::numeric,
    p_correction->>'explication',
    p_correction->>'statut_pos',
    'information',
    COALESCE((p_correction->>'shift_intermediaire_debloque')::boolean, false),
    p_correction->>'caissier_place_nom',
    p_correction->>'caissier_sortant_nom',
    p_correction->>'saisi_par_nom'
  )
  ON CONFLICT (pos_correction_id) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_c FROM public.corrections_stock_initial WHERE id = v_id;
  v_present := EXISTS (
    SELECT 1 FROM public.inventaire_lignes
     WHERE id = public._id_ligne_de_service(v_c.pos_service_sortant_id, v_c.produit_id)
       AND stock_reel IS NOT NULL
  );

  IF v_c.statut_pos = 'A_VALIDER' THEN
    v_statut := 'en_attente';
  ELSIF v_c.statut_pos = 'SANS_LITIGE' THEN
    v_statut := CASE WHEN v_present THEN 'appliquee' ELSE 'information' END;
  ELSIF v_c.statut_pos IN ('RECONNUE_SORTANT', 'VALIDEE_MANAGER') THEN
    v_statut := CASE WHEN v_present THEN 'appliquee' ELSE 'en_attente' END;
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'STATUT_CORRECTION_INVALIDE';
  END IF;

  IF v_statut = 'appliquee' THEN
    SELECT r.ancien, r.nouveau, r.reel INTO v_ancien, v_nouveau, v_reel FROM public._imputer_sortant(v_c) r;
  END IF;

  UPDATE public.corrections_stock_initial
     SET statut = v_statut, ancien_montant = v_ancien, nouveau_montant = v_nouveau, stock_reel_origine = v_reel
   WHERE id = v_id;

  IF v_statut = 'en_attente' THEN
    PERFORM public._notifier_litige_point_verifie(v_id);
  END IF;
END;
$$;

-- Droits : les fonctions internes ne s'appellent jamais de l'extérieur.
REVOKE ALL ON FUNCTION public._montants_correction_stock(public.corrections_stock_initial) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._notifier_litige_point_verifie(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.transmettre_correction_stock_initial(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transmettre_correction_stock_initial(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.corrections_stock_initial_du_point(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.corrections_stock_initial_du_point(uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.litiges_stock_initial_a_decider(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.litiges_stock_initial_a_decider(uuid) TO anon, authenticated, service_role;

-- Contrôle : 1 ligne, la correction KMS du 29/11 (Boisson 1000f, SANS_LITIGE).
SELECT produit_nom, statut, statut_pos
  FROM public.corrections_stock_initial_du_point(
    (SELECT point_id FROM public.inventaires_shifts WHERE pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb'));
