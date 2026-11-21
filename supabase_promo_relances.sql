-- =====================================================================
--  RELANCE DES CODES PROMO « CARTES COLIS » (−20 %) — brief PROMO § 7 bis
--
--  Le client a scanné l'autocollant de son sac de livraison et gardé son
--  code sur son numéro, en acceptant d'être recontacté. Le code vit dans le
--  cloud POS ; cette table en reçoit une copie pour l'onglet « Promo −20 % »
--  de l'écran Contacts, d'où l'équipe relance à la main (SMS / WhatsApp).
--
--  Alimentée chaque heure par la fonction `import-promo-relances`, qui lit le
--  cloud POS avec la clé de service (secret POS_CLE_SERVICE, côté serveur).
--  Elle garde les codes gardés AVEC consentement, pas encore utilisés, d'un
--  lot en cours ; elle retire ceux qui ont servi, expiré ou été annulés.
--  Jamais le code en clair : seulement sa forme masquée (PAM-•••QX).
--
--  FERMÉE à la clé publique, contrairement à contacts_clients : on transporte
--  des numéros. Lecture réservée à une session (fonction `session`, étape 1
--  de la sécurisation) : manager et directeur voient tout le groupe, le gérant
--  son restaurant, personne d'autre. Écriture : la fonction seule (clé de
--  service). Tant que l'app n'ouvre pas de session, l'onglet reste vide.
--
--  Idempotent — rejouable sans risque.
-- =====================================================================

CREATE TABLE IF NOT EXISTS promo_relances (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pos_code_id   uuid NOT NULL UNIQUE,          -- promo_codes.id du cloud POS
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  numero        text NOT NULL CHECK (numero ~ '^\+225[0-9]{10}$'),
  code_masque   text NOT NULL,
  pourcentage   integer NOT NULL CHECK (pourcentage BETWEEN 1 AND 100),
  active_le     timestamptz NOT NULL,
  valide_au     timestamptz NOT NULL,
  vu_le         timestamptz NOT NULL DEFAULT now()  -- dernier import qui l'a vu ; les autres sont retirés
);

CREATE INDEX IF NOT EXISTS promo_relances_resto_fin ON promo_relances (restaurant_id, valide_au);
CREATE INDEX IF NOT EXISTS promo_relances_vu_le ON promo_relances (vu_le);

ALTER TABLE promo_relances ENABLE ROW LEVEL SECURITY;
ALTER TABLE promo_relances FORCE ROW LEVEL SECURITY;
REVOKE ALL ON promo_relances FROM anon, authenticated;
GRANT SELECT ON promo_relances TO authenticated;

DROP POLICY IF EXISTS lecture_par_role ON promo_relances;
CREATE POLICY lecture_par_role ON promo_relances
  FOR SELECT TO authenticated
  USING (
    (auth.jwt() -> 'app_metadata' ->> 'role') IN ('manager', 'directeur')
    OR (
      (auth.jwt() -> 'app_metadata' ->> 'role') = 'gerant'
      AND restaurant_id = nullif(auth.jwt() -> 'app_metadata' ->> 'restaurant_id', '')::uuid
    )
  );

-- Import chaque heure (la liste « Expire dans 3 j » bouge avec l'heure, et un
-- code utilisé en caisse doit vite sortir de la liste). Même appel que les
-- autres tâches planifiées : la fonction ne fait que recopier le cloud POS.
SELECT cron.unschedule('import-promo-relances')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'import-promo-relances');
SELECT cron.schedule('import-promo-relances', '7 * * * *', $$
  SELECT net.http_post(
    url := 'https://wlwotzxnzowbkbfcpnyi.supabase.co/functions/v1/import-promo-relances',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indsd290enhuem93YmtiZmNwbnlpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NjQ1OTEsImV4cCI6MjA5MTQ0MDU5MX0.nioXBAKA05_zRIyTpJmV_d4JY5mCYueOt5cKIlL-NNk"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
$$);
