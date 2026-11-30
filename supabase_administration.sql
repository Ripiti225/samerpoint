-- Espace Administration (29/11/2026) — réservé au manager.
-- Identité des sociétés, documents officiels, contrats et abonnements, contrats
-- partenaires, véhicules, contrôles et litiges, documents du groupe, contacts
-- des administrations, calendrier des déclarations (pré-rempli, à confirmer
-- par le comptable). Conception : docs/superpowers/specs/2026-11-29-administration-design.md
-- Rejouable sans risque.

-- ── Identité des sociétés : on complète la fiche employeur (une par marque) ──
-- employeurs_paie sert déjà d'en-tête aux bulletins : une seule source.
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS forme_juridique text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS rccm text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS capital bigint;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS date_creation date;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS regime_fiscal text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS centre_impots text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS activite text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS banque text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS rib text;
ALTER TABLE employeurs_paie ADD COLUMN IF NOT EXISTS note_admin text;
INSERT INTO employeurs_paie (marque) VALUES ('samer'), ('alkayan'), ('alabraise') ON CONFLICT (marque) DO NOTHING;

-- ── Dossiers : documents, contrats, partenaires, véhicules, contrôles, groupe ─
CREATE TABLE IF NOT EXISTS admin_elements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type            text NOT NULL CHECK (type IN ('document', 'contrat', 'partenaire', 'vehicule', 'controle', 'groupe')),
  titre           text NOT NULL,
  marque          text,                                   -- société (samer, alkayan, alabraise) ; NULL = groupe
  restaurant_id   uuid REFERENCES restaurants(id) ON DELETE SET NULL,
  organisme       text,                                   -- émetteur, prestataire, partenaire, administration
  numero          text,                                   -- n° de document, de contrat, de client
  date_debut      date,                                   -- délivré le, début, date du contrôle, déposé le
  date_expiration date,                                   -- expiration, échéance, renouvellement
  montant         bigint,                                 -- coût, abonnement, amende
  periodicite     text CHECK (periodicite IS NULL OR periodicite IN ('mensuel', 'trimestriel', 'annuel', 'unique')),
  statut          text NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'termine', 'ouvert', 'clos')),
  details         jsonb NOT NULL DEFAULT '{}'::jsonb,      -- champs propres au type (immatriculation, suite donnée…)
  fichiers        jsonb NOT NULL DEFAULT '[]'::jsonb,      -- [{ url, type: 'photo'|'pdf', nom }]
  note            text,
  cree_par_nom    text,
  modifie_par_nom text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_elements_type ON admin_elements(type);

-- ── Contacts des administrations ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_contacts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisme    text NOT NULL,                            -- CNPS, Impôts, mairie, bailleur, cabinet comptable…
  nom          text,
  fonction     text,
  telephone    text,
  email        text,
  adresse      text,
  note         text,
  cree_par_nom text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ── Calendrier des déclarations ─────────────────────────────────────────────
-- Mensuel : la période M se déclare avant le `jour` de M+1. Trimestriel : avant
-- le `jour` du mois qui suit le trimestre. Annuel : l'année N se déclare avant
-- le `jour`/`mois` de N+1.
CREATE TABLE IF NOT EXISTS admin_echeances (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle          text UNIQUE,                              -- échéances pré-remplies (rejouable)
  titre        text NOT NULL,
  organisme    text,
  periodicite  text NOT NULL CHECK (periodicite IN ('mensuel', 'trimestriel', 'annuel')),
  jour         int NOT NULL CHECK (jour BETWEEN 1 AND 31),
  mois         int CHECK (mois IS NULL OR mois BETWEEN 1 AND 12),   -- annuel seulement
  marques      text[] NOT NULL DEFAULT ARRAY['samer', 'alkayan'],
  a_confirmer  boolean NOT NULL DEFAULT true,
  actif        boolean NOT NULL DEFAULT true,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Une déclaration faite : une échéance, une période, une société.
CREATE TABLE IF NOT EXISTS admin_echeances_faites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  echeance_id  uuid NOT NULL REFERENCES admin_echeances(id) ON DELETE CASCADE,
  periode      text NOT NULL,                            -- '2026-11', '2026-T4', '2026'
  marque       text NOT NULL,
  fait_le      date NOT NULL DEFAULT current_date,
  fait_par_nom text,
  note         text,
  fichiers     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (echeance_id, periode, marque)
);

-- Pré-remplissage : dates habituelles en Côte d'Ivoire, À CONFIRMER par le
-- comptable (chaque date reste modifiable dans l'app).
INSERT INTO admin_echeances (cle, titre, organisme, periodicite, jour, mois, note) VALUES
  ('cnps_mensuelle', 'CNPS : déclaration et paiement des cotisations', 'CNPS', 'mensuel', 15, NULL,
   'Mensuel au-delà de 20 salariés, trimestriel en dessous : à confirmer.'),
  ('its_mensuel', 'Impôts sur salaires (ITS, contribution nationale, FPC…)', 'Impôts (DGI)', 'mensuel', 15, NULL, NULL),
  ('tva_mensuelle', 'TVA', 'Impôts (DGI)', 'mensuel', 15, NULL,
   'Le 10, le 15 ou le 20 selon l''activité : à confirmer.'),
  ('disa_annuelle', 'DISA (déclaration individuelle des salaires annuels)', 'CNPS', 'annuel', 31, 1, NULL),
  ('salaires_annuelle', 'Déclaration annuelle des salaires (impôts)', 'Impôts (DGI)', 'annuel', 30, 4, NULL),
  ('etats_financiers', 'États financiers (bilan SYSCOHADA)', 'Impôts (DGI)', 'annuel', 30, 6, NULL),
  ('patente', 'Patente (contribution des patentes)', 'Impôts (DGI)', 'annuel', 31, 3, 'Date à demander au comptable.')
ON CONFLICT (cle) DO NOTHING;

-- ── Rappels déjà envoyés (fonction rappels-administration) ───────────────────
CREATE TABLE IF NOT EXISTS admin_rappels_envoyes (
  cle        text PRIMARY KEY,
  message    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Droits (même posture que le reste de l'app : clé publique, RLS ouvert) ──
ALTER TABLE admin_elements ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_echeances ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_echeances_faites ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_rappels_envoyes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_elements_tout ON admin_elements;
CREATE POLICY admin_elements_tout ON admin_elements FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS admin_contacts_tout ON admin_contacts;
CREATE POLICY admin_contacts_tout ON admin_contacts FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS admin_echeances_tout ON admin_echeances;
CREATE POLICY admin_echeances_tout ON admin_echeances FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS admin_echeances_faites_tout ON admin_echeances_faites;
CREATE POLICY admin_echeances_faites_tout ON admin_echeances_faites FOR ALL USING (true) WITH CHECK (true);
-- Rappels envoyés : écrits par la fonction serveur seulement (clé service).
GRANT SELECT, INSERT, UPDATE, DELETE ON admin_elements, admin_contacts, admin_echeances, admin_echeances_faites TO anon, authenticated;
