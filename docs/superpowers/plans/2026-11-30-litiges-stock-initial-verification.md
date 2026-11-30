# Litiges de stock initial d'un jour sur l'autre — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dans Vérification, voir et décider tous les litiges de stock initial en attente quel que soit le jour, marquer « À revoir » un point déjà vérifié qui en porte un, avertir avant de vérifier, libellés justes, notifier le manager quand un litige tombe sur un point déjà vérifié.

**Architecture:** Un script SQL rejouable ajoute une fonction de liste par restaurant, renvoie `statut_pos`, et notifie depuis `transmettre_correction_stock_initial`. Logique pure (libellés, regroupement par point, avertissement) dans `lib/litigesStockInitial.js` testée par node:test. L'affichage réutilise la carte de `components/LitigesStockInitial.js`, extraite dans `components/CarteLitigeStock.js`.

**Tech Stack:** Expo / React Native web, Supabase (PL/pgSQL, pg_net), node:test.

Spec : `docs/superpowers/specs/2026-11-30-litiges-stock-initial-verification-design.md`

## Global Constraints

- Interface et messages en français courant, montants en « F » avec `toLocaleString('fr-FR')`.
- Ne jamais modifier `points.verifie`, `verifie_par`, `verifie_at` pour « À revoir » : calculé à la lecture.
- Aucun changement au calcul des montants (`_montant_correction_stock`, `_imputer_sortant`, `_imputer_place`, `decider_correction_stock_initial`).
- Une erreur de notification ne fait jamais échouer `transmettre_correction_stock_initial` (le pont).
- Tant que le script SQL n'est pas passé, l'écran marche comme aujourd'hui (lecture en erreur = liste vide).
- Le script SQL est passé sur la vraie base **seulement après accord de l'utilisateur** (question QCM).
- Pas de publication (Vercel / EAS) dans ce plan : commit + push seulement.
- Git : préfixer les commandes par `DEVELOPER_DIR=/Library/Developer/CommandLineTools`. Ne committer que les fichiers du chantier (l'arbre contient d'autres modifications : `app/verification.js` galerie photo, `graphify-out/`, `.claude/settings.json`).

---

### Task 1: Logique pure — libellés, regroupement par point, avertissement

**Files:**
- Create: `lib/litigesStockInitial.js`
- Test: `lib/litigesStockInitial.test.mjs`

**Interfaces:**
- Produces:
  - `libelleLitigeStock(statut: string, statutPos: string | null): string | null`
  - `litigesEnAttenteParPoint(litiges: Array<{ point_sortant_id?: string, point_place_id?: string }>): Record<string, number>`
  - `texteLitigesNonDecides(n: number): string | null`

- [ ] **Step 1: Écrire le test**

```js
// lib/litigesStockInitial.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { libelleLitigeStock, litigesEnAttenteParPoint, texteLitigesNonDecides } from './litigesStockInitial.js'

test('libellé selon le statut et le statut de la caisse', () => {
  assert.equal(libelleLitigeStock('appliquee', 'SANS_LITIGE'),
    'Sans litige : la caissière du soir avait mal compté, rien ne manque')
  assert.equal(libelleLitigeStock('appliquee', 'RECONNUE_SORTANT'),
    'Réglé sur place avec le code de la caissière du soir')
  assert.equal(libelleLitigeStock('appliquee', 'VALIDEE_MANAGER'),
    'Réglé sur place avec le code d’un manager')
  assert.equal(libelleLitigeStock('appliquee', null), 'Réglé sur place')
  assert.equal(libelleLitigeStock('information', 'SANS_LITIGE'), 'Pour information')
  assert.equal(libelleLitigeStock('validee', 'A_VALIDER'), 'Validé : le sortant paie')
  assert.equal(libelleLitigeStock('annulee', 'A_VALIDER'), 'Annulé : le caissier sur place paie')
  assert.equal(libelleLitigeStock('en_attente', 'A_VALIDER'), null)
})

test('compte les litiges en attente par point, sortant et sur place', () => {
  const res = litigesEnAttenteParPoint([
    { point_sortant_id: 'p28', point_place_id: 'p29' },
    { point_sortant_id: 'p28', point_place_id: 'p28' },
    { point_sortant_id: null, point_place_id: 'p30' },
  ])
  assert.deepEqual(res, { p28: 2, p29: 1, p30: 1 })
  assert.deepEqual(litigesEnAttenteParPoint(null), {})
})

test('texte de l’avertissement avant vérification', () => {
  assert.equal(texteLitigesNonDecides(0), null)
  assert.equal(texteLitigesNonDecides(1), '1 litige de stock initial non décidé')
  assert.equal(texteLitigesNonDecides(3), '3 litiges de stock initial non décidés')
})
```

- [ ] **Step 2: Lancer, vérifier l'échec**

Run: `node lib/litigesStockInitial.test.mjs`
Expected: FAIL (`Cannot find module './litigesStockInitial.js'`)

- [ ] **Step 3: Implémenter**

```js
// lib/litigesStockInitial.js
// ──────────────────────────────────────────────────────────────────────────────
// Litiges de stock initial (correction du stock par la caissière qui ouvre) :
// libellés, regroupement par point pour la pastille « À revoir », avertissement
// avant vérification. Logique pure. Tests : lib/litigesStockInitial.test.mjs
// ──────────────────────────────────────────────────────────────────────────────

const LIBELLES_APPLIQUEE = {
  SANS_LITIGE: 'Sans litige : la caissière du soir avait mal compté, rien ne manque',
  RECONNUE_SORTANT: 'Réglé sur place avec le code de la caissière du soir',
  VALIDEE_MANAGER: 'Réglé sur place avec le code d’un manager',
}

const LIBELLES = {
  validee: 'Validé : le sortant paie',
  annulee: 'Annulé : le caissier sur place paie',
  information: 'Pour information',
}

export function libelleLitigeStock(statut, statutPos) {
  if (statut === 'appliquee') return LIBELLES_APPLIQUEE[statutPos] || 'Réglé sur place'
  return LIBELLES[statut] || null
}

// Un litige compte pour le point du soir ET celui du matin (une seule fois si
// c'est le même point).
export function litigesEnAttenteParPoint(litiges) {
  const parPoint = {}
  for (const l of litiges || []) {
    const points = new Set([l.point_sortant_id, l.point_place_id].filter(Boolean))
    for (const id of points) parPoint[id] = (parPoint[id] || 0) + 1
  }
  return parPoint
}

export function texteLitigesNonDecides(n) {
  if (!n) return null
  return n > 1 ? `${n} litiges de stock initial non décidés` : '1 litige de stock initial non décidé'
}
```

- [ ] **Step 4: Lancer, vérifier le succès**

Run: `node lib/litigesStockInitial.test.mjs`
Expected: 3 tests pass.

- [ ] **Step 5: Commit**

```bash
DEVELOPER_DIR=/Library/Developer/CommandLineTools git add lib/litigesStockInitial.js lib/litigesStockInitial.test.mjs
DEVELOPER_DIR=/Library/Developer/CommandLineTools git commit -m "feat(verification): logique des litiges de stock initial (libellés, À revoir, avertissement)"
```

---

### Task 2: Script SQL — liste par restaurant, statut_pos, notification

**Files:**
- Create: `supabase_litiges_stock_initial_liste.sql`

**Interfaces:**
- Consumes: `corrections_stock_initial`, `_montant_correction_stock(inventaire_lignes, numeric, numeric)`, `_id_ligne_de_service(uuid, text)`, `_imputer_sortant(corrections_stock_initial)` (script `supabase_correction_stock_initial.sql`).
- Produces (RPC, appelables par `anon`):
  - `corrections_stock_initial_du_point(p_point_id uuid)` — mêmes colonnes qu'avant **+ `statut_pos text`** (dernière colonne).
  - `litiges_stock_initial_a_decider(p_restaurant_id uuid)` → colonnes : `id, produit_nom, stock_reporte, stock_corrige, explication, statut, statut_pos, shift_intermediaire_debloque, caissier_place_nom, caissier_sortant_nom, saisi_par_nom, sortant_arrive, montant_si_valide, montant_si_annule, nouveau_montant, decide_par, point_sortant_id, date_sortant, point_sortant_verifie, point_place_id, date_place`. Seulement `statut = 'en_attente'`, tri `created_at`.

- [ ] **Step 1: Écrire le script**

```sql
-- =====================================================================
--  LITIGES DE STOCK INITIAL VISIBLES D'UN JOUR SUR L'AUTRE (30/11/2026)
--  Spéc : docs/superpowers/specs/2026-11-30-litiges-stock-initial-verification-design.md
--
--  1. _montants_correction_stock : les deux montants possibles d'un litige,
--     partagés entre la fonction par point et la liste par restaurant.
--  2. corrections_stock_initial_du_point renvoie aussi statut_pos (libellés).
--  3. litiges_stock_initial_a_decider : tous les litiges en attente d'un
--     restaurant, avec les points du soir et du matin.
--  4. Notification (app + Web Push + Expo) quand un litige en attente arrive
--     sur un point déjà vérifié. Une erreur d'envoi ne bloque jamais le pont.
--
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
    headers := '__ENTETES_CRON__'::jsonb,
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
```

Remplacer `'__ENTETES_CRON__'` par **exactement** la chaîne `headers := '…'` de `supabase_alertes_stock_cron.sql` ligne 12 (même `Content-Type` et même `Authorization: Bearer` que le cron existant). Vérifier ensuite qu'il ne reste aucun `__ENTETES_CRON__` dans le fichier.

Puis, dans le même fichier, recopier **à l'identique** `transmettre_correction_stock_initial` depuis `supabase_correction_stock_initial.sql` (lignes 206 à 276) en ajoutant, juste après le dernier `UPDATE public.corrections_stock_initial SET statut = v_statut, …` et avant `END;` :

```sql
  IF v_statut = 'en_attente' THEN
    PERFORM public._notifier_litige_point_verifie(v_id);
  END IF;
```

Fin du fichier :

```sql
REVOKE ALL ON FUNCTION public._montants_correction_stock(public.corrections_stock_initial) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._notifier_litige_point_verifie(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.transmettre_correction_stock_initial(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transmettre_correction_stock_initial(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.corrections_stock_initial_du_point(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.litiges_stock_initial_a_decider(uuid) TO anon, authenticated, service_role;

-- Contrôle : 1 ligne, la correction KMS du 29/11 avec statut_pos = SANS_LITIGE.
SELECT produit_nom, statut, statut_pos
  FROM public.corrections_stock_initial_du_point(
    (SELECT point_id FROM public.inventaires_shifts WHERE pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb'));
```

Note : `SECURITY DEFINER` + appel interne → les fonctions `_…` restent appelables par le propriétaire même après REVOKE (même posture que les `_imputer_*` existants).

- [ ] **Step 2: Tester sur la vraie base dans une transaction annulée — APRÈS accord de l'utilisateur (QCM)**

Via `mcp__claude_ai_Supabase__execute_sql` (projet `wlwotzxnzowbkbfcpnyi`) : `BEGIN;` + contenu du script + scénario ci-dessous + `ROLLBACK;` en une seule requête. Le `net.http_post` ne part qu'au COMMIT (pg_net est transactionnel), donc aucun push réel.

```sql
-- Scénario : simuler une correction A_VALIDER sur le soir du 28/11 KMS (point vérifié ?)
UPDATE public.points SET verifie = true
 WHERE id = (SELECT point_id FROM public.inventaires_shifts WHERE pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb');
SELECT public.transmettre_correction_stock_initial(jsonb_build_object(
  'pos_correction_id', '00000000-0000-0000-0000-0000000000a1',
  'restaurant_id', (SELECT restaurant_id FROM public.inventaires_shifts WHERE pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb'),
  'pos_service_place_id', '81d42c78-bac5-4d43-9e42-f96681645399',
  'pos_service_sortant_id', '98197dd0-b924-4de4-a62f-215c7ad566eb',
  'produit_id', (SELECT produit_id FROM public.inventaire_lignes l JOIN public.inventaires_shifts s ON s.id = l.inventaire_id
                  WHERE s.pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb' AND l.produit_nom = 'Boisson 1000f'),
  'produit_nom', 'Boisson 1000f', 'prix', 1000, 'stock_reporte', 44, 'stock_corrige', 42,
  'explication', 'test', 'statut_pos', 'A_VALIDER', 'caissier_place_nom', 'TEST', 'caissier_sortant_nom', 'TEST'));
-- rejeu : ne doit rien créer de plus
SELECT public.transmettre_correction_stock_initial(jsonb_build_object(
  'pos_correction_id', '00000000-0000-0000-0000-0000000000a1', 'restaurant_id', NULL,
  'pos_service_place_id', '81d42c78-bac5-4d43-9e42-f96681645399', 'pos_service_sortant_id', '98197dd0-b924-4de4-a62f-215c7ad566eb',
  'produit_id', 'x', 'produit_nom', 'x', 'prix', 1000, 'stock_reporte', 1, 'stock_corrige', 0, 'explication', 'x', 'statut_pos', 'A_VALIDER'));
SELECT (SELECT count(*) FROM public.notifications WHERE type = 'litige_stock_point_verifie' AND created_at > now() - interval '1 minute') AS notifs,
       (SELECT message FROM public.notifications WHERE type = 'litige_stock_point_verifie' ORDER BY created_at DESC LIMIT 1) AS message,
       (SELECT count(*) FROM public.litiges_stock_initial_a_decider(
          (SELECT restaurant_id FROM public.inventaires_shifts WHERE pos_service_id = '98197dd0-b924-4de4-a62f-215c7ad566eb'))) AS a_decider;
ROLLBACK;
```

Expected : `notifs = 1`, message « Al Kayan KMS — point du 28/11 déjà vérifié : Boisson 1000f, noté 44 le soir, trouvé 42 le matin (2000 F). À décider dans Vérification. », `a_decider = 1`. Deuxième scénario identique avec `statut_pos = 'SANS_LITIGE'` → `notifs = 0`.

- [ ] **Step 3: Commit**

```bash
DEVELOPER_DIR=/Library/Developer/CommandLineTools git add supabase_litiges_stock_initial_liste.sql
DEVELOPER_DIR=/Library/Developer/CommandLineTools git commit -m "feat(sql): liste des litiges de stock initial par restaurant + notification sur point vérifié"
```

---

### Task 3: Carte partagée, liste « à décider » et libellés

**Files:**
- Create: `components/CarteLitigeStock.js`
- Create: `components/ListeLitigesStockADecider.js`
- Modify: `components/LitigesStockInitial.js` (utilise la carte, retire `LIBELLES`)
- Modify: `lib/correctionStockInitial.js` (ajout `chargerLitigesADecider`)

**Interfaces:**
- Consumes: `libelleLitigeStock` (Task 1) ; RPC `litiges_stock_initial_a_decider` (Task 2) ; `deciderLitigeStock(id, decision, par)` existant.
- Produces:
  - `chargerLitigesADecider(restaurantId: string): Promise<Litige[]>` (erreur → `[]`)
  - `<CarteLitigeStock litige par enCours onDecider onOuvrirPoint? />` — `onDecider(litige, 'validee' | 'annulee')`, `onOuvrirPoint(pointId)` facultatif (affiche les dates cliquables si fourni).
  - `<ListeLitigesStockADecider litiges par onDecide onOuvrirPoint />` — `litiges` vient du parent (chargé une fois dans Vérification, sert aussi aux pastilles).

- [ ] **Step 1: `lib/correctionStockInitial.js` — ajouter**

```js
// Tous les litiges en attente d'un restaurant, tous jours confondus.
export async function chargerLitigesADecider(restaurantId) {
  if (!restaurantId) return []
  const { data, error } = await supabase.rpc('litiges_stock_initial_a_decider', { p_restaurant_id: restaurantId })
  return error ? [] : data || []
}
```

- [ ] **Step 2: Créer `components/CarteLitigeStock.js`**

Déplacer depuis `LitigesStockInitial.js` : `fcfa`, la fonction `confirmer` (Alert Valider/Annuler, inchangée), le rendu d'une carte et les styles `carte, produit, ligne, alerte, statut, chargement, boutons, bouton, valider, annuler, inactif, boutonTxt, lien`. Le statut affiché utilise `libelleLitigeStock(l.statut, l.statut_pos)` :

```js
import { useMemo } from 'react'
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { libelleLitigeStock } from '../lib/litigesStockInitial'

const fcfa = (n) => `${Math.round(n || 0).toLocaleString('fr-FR')} F`
const jour = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—')

// Valider : le sortant paie. Annuler : le caissier sur place paie.
export default function CarteLitigeStock({ litige: l, enCours, onDecider, onOuvrirPoint }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])

  function confirmer(decision) {
    const valider = decision === 'validee'
    const nom = valider ? l.caissier_sortant_nom || 'Le caissier sortant' : l.caissier_place_nom || 'Le caissier sur place'
    const montant = valider ? l.montant_si_valide : l.montant_si_annule
    Alert.alert(
      valider ? 'Valider ce litige ?' : 'Annuler cette correction ?',
      `${nom} paiera ${fcfa(montant)}.`,
      [
        { text: 'Retour', style: 'cancel' },
        { text: 'Confirmer', onPress: () => onDecider(l, decision) },
      ],
    )
  }

  const libelle = libelleLitigeStock(l.statut, l.statut_pos)
  return (
    <View style={styles.carte}>
      <Text style={styles.produit}>{l.produit_nom} : {l.stock_reporte} → {l.stock_corrige}</Text>
      <Text style={styles.ligne}>
        Corrigé par {l.saisi_par_nom || l.caissier_place_nom || '—'} · Sortant : {l.caissier_sortant_nom || '—'}
      </Text>
      {onOuvrirPoint && (
        <View style={styles.dates}>
          <TouchableOpacity disabled={!l.point_sortant_id} onPress={() => onOuvrirPoint(l.point_sortant_id)}
            accessibilityRole="button" accessibilityLabel={`Ouvrir le point du ${jour(l.date_sortant)}`}>
            <Text style={styles.lien}>Soir : point du {jour(l.date_sortant)}{l.point_sortant_verifie ? ' (déjà vérifié)' : ''}</Text>
          </TouchableOpacity>
          <TouchableOpacity disabled={!l.point_place_id} onPress={() => onOuvrirPoint(l.point_place_id)}
            accessibilityRole="button" accessibilityLabel={`Ouvrir le point du ${jour(l.date_place)}`}>
            <Text style={styles.lien}>Matin : point du {jour(l.date_place)}</Text>
          </TouchableOpacity>
        </View>
      )}
      <Text style={styles.ligne}>« {l.explication} »</Text>
      {l.shift_intermediaire_debloque && (
        <Text style={styles.alerte}>
          Un shift a été débloqué sans comptage entre les deux : le chiffre vient d’un caissier plus ancien.
        </Text>
      )}
      {l.statut !== 'en_attente' ? (
        <Text style={styles.statut}>
          {libelle}{l.decide_par ? ` · ${l.decide_par}` : ''}{l.nouveau_montant ? ` · ${fcfa(l.nouveau_montant)}` : ''}
        </Text>
      ) : enCours ? (
        <ActivityIndicator color={colors.primary} style={styles.chargement} />
      ) : (
        <>
          {!l.sortant_arrive && <Text style={styles.alerte}>Le shift du sortant n’est pas encore arrivé.</Text>}
          <View style={styles.boutons}>
            <TouchableOpacity
              style={[styles.bouton, styles.valider, !l.sortant_arrive && styles.inactif]}
              disabled={!l.sortant_arrive}
              onPress={() => confirmer('validee')}
              accessibilityRole="button"
            >
              <Text style={styles.boutonTxt}>
                Valider : le sortant paie{l.montant_si_valide != null ? ` ${fcfa(l.montant_si_valide)}` : ''}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.bouton, styles.annuler]} onPress={() => confirmer('annulee')} accessibilityRole="button">
              <Text style={styles.boutonTxt}>Annuler : sur place paie {fcfa(l.montant_si_annule)}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  carte: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 8, backgroundColor: colors.surface },
  produit: { fontSize: 15, fontWeight: '700', color: colors.text },
  ligne: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  lien: { fontSize: 13, color: colors.primary, fontWeight: '600', paddingVertical: 6 },
  alerte: { fontSize: 13, color: colors.warningDark, marginTop: 6, fontWeight: '600' },
  statut: { fontSize: 13, color: colors.textMuted, marginTop: 8, fontWeight: '700' },
  chargement: { marginTop: 10 },
  boutons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  bouton: { flexGrow: 1, flexBasis: 160, minHeight: 48, borderRadius: 8, padding: 10, alignItems: 'center', justifyContent: 'center' },
  valider: { backgroundColor: '#3B6D11' },
  annuler: { backgroundColor: '#A32D2D' },
  inactif: { opacity: 0.5 },
  boutonTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 13, textAlign: 'center' },
})
```

- [ ] **Step 3: Réécrire `components/LitigesStockInitial.js` avec la carte**

```js
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { chargerLitigesStock, deciderLitigeStock } from '../lib/correctionStockInitial'
import CarteLitigeStock from './CarteLitigeStock'

// Litiges de stock initial d'un point (onglet Stock de Vérification).
export default function LitigesStockInitial({ pointId, par, onDecide }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])
  const [litiges, setLitiges] = useState([])
  const [enCours, setEnCours] = useState(null)

  const charger = useCallback(async () => {
    setLitiges(pointId ? await chargerLitigesStock(pointId) : [])
  }, [pointId])

  useEffect(() => { charger() }, [charger])

  async function decider(litige, decision) {
    setEnCours(litige.id)
    try {
      await deciderLitigeStock(litige.id, decision, par)
      await charger()
      await onDecide?.()
    } catch (e) {
      Alert.alert('Décision impossible', e?.message || 'Réessayez plus tard.')
    } finally {
      setEnCours(null)
    }
  }

  if (litiges.length === 0) return null
  return (
    <View style={styles.bloc}>
      <Text style={styles.titre}>Litiges de stock initial ({litiges.length})</Text>
      {litiges.map((l) => (
        <CarteLitigeStock key={l.id} litige={l} enCours={enCours === l.id} onDecider={decider} />
      ))}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  bloc: { marginBottom: 16 },
  titre: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 },
})
```

- [ ] **Step 4: Créer `components/ListeLitigesStockADecider.js`**

```js
import { useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { deciderLitigeStock } from '../lib/correctionStockInitial'
import CarteLitigeStock from './CarteLitigeStock'

// En haut de Vérification : tous les litiges de stock initial en attente du
// restaurant, tous jours confondus. La liste vient du parent, qui s'en sert
// aussi pour les pastilles « À revoir ».
export default function ListeLitigesStockADecider({ litiges, par, onDecide, onOuvrirPoint }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])
  const [enCours, setEnCours] = useState(null)

  async function decider(litige, decision) {
    setEnCours(litige.id)
    try {
      await deciderLitigeStock(litige.id, decision, par)
      await onDecide?.()
    } catch (e) {
      Alert.alert('Décision impossible', e?.message || 'Réessayez plus tard.')
    } finally {
      setEnCours(null)
    }
  }

  if (!litiges?.length) return null
  return (
    <View style={styles.bloc}>
      <Text style={styles.titre}>Litiges de stock initial à décider ({litiges.length})</Text>
      <Text style={styles.aide}>Le stock trouvé le matin ne correspond pas à celui noté la veille au soir.</Text>
      {litiges.map((l) => (
        <CarteLitigeStock key={l.id} litige={l} enCours={enCours === l.id} onDecider={decider} onOuvrirPoint={onOuvrirPoint} />
      ))}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  bloc: { marginBottom: 16, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.warningDark, backgroundColor: colors.surface },
  titre: { fontSize: 15, fontWeight: '700', color: colors.warningDark },
  aide: { fontSize: 13, color: colors.textMuted, marginTop: 2, marginBottom: 8 },
})
```

- [ ] **Step 5: Lint + tests**

Run: `npm run lint && for f in lib/*.test.mjs; do node "$f" || exit 1; done`
Expected: 0 erreur, 0 échec.

- [ ] **Step 6: Commit**

```bash
DEVELOPER_DIR=/Library/Developer/CommandLineTools git add components/CarteLitigeStock.js components/ListeLitigesStockADecider.js components/LitigesStockInitial.js lib/correctionStockInitial.js
DEVELOPER_DIR=/Library/Developer/CommandLineTools git commit -m "feat(verification): carte de litige de stock partagée, liste à décider, libellés justes"
```

---

### Task 4: Brancher dans Vérification — liste, « À revoir », avertissement

**Files:**
- Modify: `app/verification.js` (imports ; état `litigesADecider` ; `chargerPointsResto` ; `inventaireEnAttente` ~l.528 ; liste des points ~l.1954-2018 ; résumé ~l.2056 ; pied de fiche ~l.4151)

**Interfaces:**
- Consumes: `chargerLitigesADecider` (Task 3), `litigesEnAttenteParPoint`, `texteLitigesNonDecides` (Task 1), `<ListeLitigesStockADecider>` (Task 3).

⚠️ `app/verification.js` a déjà des modifications non commitées (galerie photo). Ne committer que les hunks de cette tâche : `git add -p app/verification.js`.

- [ ] **Step 1: Imports et état**

```js
import ListeLitigesStockADecider from '../components/ListeLitigesStockADecider'
import { chargerLitigesADecider } from '../lib/correctionStockInitial'
import { litigesEnAttenteParPoint, texteLitigesNonDecides } from '../lib/litigesStockInitial'
```

Dans le composant, à côté de `const liste = useMemo(...)` :

```js
  const [litigesADecider, setLitigesADecider] = useState([])
  const litigesParPoint = useMemo(() => litigesEnAttenteParPoint(litigesADecider), [litigesADecider])
  const recompterLitiges = useCallback(async (restoId) => {
    setLitigesADecider(await chargerLitigesADecider(restoId))
  }, [])
```

- [ ] **Step 2: Charger avec les points**

Dans `chargerPointsResto`, remplacer le `Promise.all` par un appel qui lance aussi la liste des litiges :

```js
    const [duMois, enRetard] = await Promise.all([
      supabase.from('points').select('*').eq('restaurant_id', restoId)
        .gte('date', debut).lt('date', finExclue).order('date', { ascending: false }),
      supabase.from('points').select('*').eq('restaurant_id', restoId)
        .lt('date', debut).eq('valide', true).eq('verifie', false).order('date'),
      recompterLitiges(restoId),
    ])
```

Dans `changerResto`, ajouter `setLitigesADecider([])` après `setPoints([])`.

- [ ] **Step 3: Ouvrir un point par son id (dates des cartes)**

```js
  async function ouvrirPointParId(pointId) {
    if (!pointId) return
    const local = points.find(p => p.id === pointId)
    if (local) return ouvrirPoint(local)
    const { data } = await supabase.from('points').select('*').eq('id', pointId).maybeSingle()
    if (data) ouvrirPoint(data)
  }
```

- [ ] **Step 4: Afficher la liste en haut du ScrollView des points**

Juste après l'ouverture `<ScrollView style={styles.body} …>` (avant `{liste.aVerifier.length === 0 && …}`) :

```jsx
          <ListeLitigesStockADecider
            litiges={litigesADecider}
            par={userNom || roleActif || 'Manager'}
            onDecide={() => recompterLitiges(restoSelectionne?.id)}
            onOuvrirPoint={ouvrirPointParId}
          />
```

Et le message « Aucun point » ne doit pas cacher la liste : la liste est rendue avant ce bloc, rien d'autre à changer.

- [ ] **Step 5: Pastille « À revoir »**

Historique (ligne compacte ~l.2006) :

```jsx
                        <View style={[styles.pointStatut, {
                          backgroundColor: litigesParPoint[point.id] && point.verifie
                            ? colors.warningDark
                            : point.verifie ? colors.success : colors.textMuted,
                        }]} />
                        <Text style={styles.ligneDate}>
                          {formatJour(point.date)}{!point.valide ? ' · en cours' : ''}
                          {litigesParPoint[point.id] && point.verifie ? ' · à revoir' : ''}
                        </Text>
```

Cartes « À vérifier » (~l.1978), dans `<View style={styles.alertes}>` :

```jsx
                            {litigesParPoint[point.id] > 0 && puce('orange', texteLitigesNonDecides(litigesParPoint[point.id]))}
```

Résumé du point (~l.2056) :

```js
                const nLitiges = litigesParPoint[p?.id] || 0
                const statut = p?.verifie && nLitiges
                  ? puce('orange', `À revoir · ${texteLitigesNonDecides(nLitiges)}`)
                  : p?.verifie
                    ? puce('vert', `Vérifié par ${p.verifie_par || '—'}`)
                    : p?.valide ? puce('orange', 'À vérifier') : puce('gris', 'En cours · pas encore validé')
```

Vérifier que `puce` accepte `'orange'` (déjà utilisé : `puce('orange', 'À vérifier')`).

- [ ] **Step 6: Avertissement avant vérification**

Dans `inventaireEnAttente()`, avant `return restes` :

```js
    const litiges = texteLitigesNonDecides(litigesParPoint[pointSelectionne?.id] || 0)
    if (litiges) restes.push(litiges)
```

- [ ] **Step 7: Rafraîchir après une décision dans l'onglet Stock**

Le bloc existant :

```jsx
                  <LitigesStockInitial
                    pointId={pointSelectionne?.id}
                    par={userNom || roleActif || 'Manager'}
                    onDecide={() => { chargerInventaire(pointSelectionne); recompterLitiges(restoSelectionne?.id) }}
                  />
```

- [ ] **Step 8: Lint, tests, export web**

Run: `npm run lint && for f in lib/*.test.mjs; do node "$f" || exit 1; done && npx expo export -p web --output-dir /private/tmp/claude-501/-Users-macbookpro-samtrackly/export-litiges`
Expected: 0 erreur lint, 0 échec, export terminé sans erreur. (Ne jamais lancer `expo start`.)

- [ ] **Step 9: Commit + push**

```bash
DEVELOPER_DIR=/Library/Developer/CommandLineTools git add -p app/verification.js   # hunks de cette tâche seulement
DEVELOPER_DIR=/Library/Developer/CommandLineTools git commit -m "feat(verification): litiges de stock à décider en tête, point « À revoir », avertissement avant vérification"
DEVELOPER_DIR=/Library/Developer/CommandLineTools git push
graphify update .
```

---

### Task 5: Passage du SQL et mémoire

- [ ] **Step 1:** Demander par QCM à l'utilisateur s'il passe lui-même `supabase_litiges_stock_initial_liste.sql` ou si je l'applique (`apply_migration`). Après passage : relancer la requête de contrôle de fin de script (1 ligne, `SANS_LITIGE`).
- [ ] **Step 2:** Mettre à jour la mémoire `litiges-stock-initial-verification.md` (+ ligne dans `MEMORY.md`) : poussé, SQL passé ou non, publication en attente.
- [ ] **Step 3:** Mettre à jour `handoff.md`.
