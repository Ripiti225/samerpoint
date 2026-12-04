# Photo et sanction à la réponse récupérée — plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** À « Réponse récupérée », demander une photo facultative et une sanction obligatoire ; la mise à pied a des dates et est retenue sur la paie ; lettre de sanction en PDF ; gérant prévenu ; avertissement dans Présences.

**Architecture:** Logique pure dans `lib/sanctions.js` (liste, vérification, libellés, jours de mise à pied) et `lib/lettreSanction.js` (texte de la lettre), testée avec `node:test`. Colonnes ajoutées à `demandes_explication` (+ `jours_mise_a_pied` dans `lignes_etat_salaire`). Paie : `ligneEtat` / `ligneAdministration` reçoivent un `Set` de jours de mise à pied, chargé par `preparerEtat`. UI : nouvelle feuille `components/demandes/FeuilleReponse.js`, carte commune enrichie, écran Présences.

**Tech Stack:** Expo SDK 54 / React Native 0.81 (web + iOS + Android), Supabase, `node:test`.

Conception : `docs/superpowers/specs/2026-12-04-explication-sanction-design.md`.

## Global Constraints

- Tout le texte visible est en français courant, montants en FCFA, jamais de code technique dans un message.
- Dates choisies au calendrier (`ChampDate`), jamais tapées.
- Photos : bucket `photos` uniquement (via `usePhoto`), vignettes avec `miniature()`.
- Mise à pied : 1 à 8 jours calendaires (`MISE_A_PIED_MAX_JOURS = 8`), fin ≥ début.
- Sanction obligatoire à la confirmation ; « Aucune sanction » est un choix valide.
- Pas de rattrapage des anciennes demandes (sanction NULL).
- Tests : `for f in lib/*.test.mjs; do node "$f"; done` (0 échec) et `npm run lint` (0 erreur).
- Les imports entre fichiers de `lib/` testés sous Node portent l'extension `.js`.
- Travail dans le dossier `/Users/macbookpro/samtrackly-sanction` (branche `feat/explication-sanction`), commits conventionnels en français, `export DEVELOPER_DIR=/Library/Developer/CommandLineTools` avant git.
- Rien n'est publié (Vercel / EAS) dans ce plan : publication sur feu vert de l'utilisateur, APRÈS la migration.

---

### Task 1: Migration SQL

**Files:**
- Create: `supabase_explication_sanction.sql`

**Interfaces:**
- Produces: colonnes `demandes_explication.sanction`, `sanction_autre`, `mise_a_pied_debut`, `mise_a_pied_fin`, `sanction_par_nom`, `sanction_at`, `reponse_photo_url` ; `lignes_etat_salaire.jours_mise_a_pied integer default 0`.

- [ ] **Step 1: Écrire le fichier**

```sql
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

ALTER TABLE public.lignes_etat_salaire
  ADD COLUMN IF NOT EXISTS jours_mise_a_pied integer NOT NULL DEFAULT 0;

-- Contrôle : 7 colonnes ajoutées + 1 sur les lignes d'état.
SELECT table_name, column_name FROM information_schema.columns
 WHERE (table_name = 'demandes_explication' AND column_name IN
        ('sanction','sanction_autre','mise_a_pied_debut','mise_a_pied_fin','sanction_par_nom','sanction_at','reponse_photo_url'))
    OR (table_name = 'lignes_etat_salaire' AND column_name = 'jours_mise_a_pied')
 ORDER BY 1, 2;
```

- [ ] **Step 2: Vérifier que les lignes existantes respectent les contraintes**

Run (Supabase MCP `execute_sql`, projet `wlwotzxnzowbkbfcpnyi`, lecture seule) :
`select count(*) from demandes_explication where mise_a_pied_debut is not null;`
Expected: erreur « column does not exist » (colonnes pas encore créées) — rien ne peut violer les contraintes : toutes les anciennes lignes auront `sanction` NULL et pas de dates.

- [ ] **Step 3: Commit**

```bash
git add supabase_explication_sanction.sql
git commit -m "feat(sql): sanction et photo sur les demandes d'explication, jours de mise à pied sur les lignes d'état"
```

La migration est passée **par l'utilisateur** (ou sur son accord) avant toute publication : sans elle, la confirmation et la préparation des états de salaire échouent.

---

### Task 2: `lib/sanctions.js` — liste, vérification, libellés, jours de mise à pied

**Files:**
- Create: `lib/sanctions.js`
- Test: `lib/sanctions.test.mjs`

**Interfaces:**
- Consumes: `bornesMois(mois)` de `lib/etatSalaire.js` → `{ debut, fin, nbJours }`.
- Produces:
  - `SANCTIONS: Array<{ cle: string, label: string }>`
  - `MISE_A_PIED_MAX_JOURS = 8`
  - `nbJoursMiseAPied(debut: string, fin: string): number`
  - `verifierSanction({ sanction, autre, debut, fin }): { ok: boolean, erreur: string|null }`
  - `champsSanction({ sanction, autre, debut, fin }, { userNom, maintenant }): object` (champs à écrire)
  - `libelleSanction(d): string|null` (d = ligne `demandes_explication`)
  - `joursMiseAPied(sanctions: Array, travailleurId: string, mois: string): Set<string>`
  - `miseAPiedDuJour(sanctions: Array, travailleurId: string, date: string): object|null`
  - `fmtJourMois(iso): string` ('05/12')

- [ ] **Step 1: Écrire les tests qui échouent**

```js
// node lib/sanctions.test.mjs
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  SANCTIONS, champsSanction, joursMiseAPied, libelleSanction, miseAPiedDuJour, nbJoursMiseAPied, verifierSanction,
} from './sanctions.js'

describe('SANCTIONS', () => {
  test('six choix dans l’ordre', () => {
    assert.deepEqual(SANCTIONS.map(s => s.cle), ['aucune', 'avertissement', 'blame', 'mise_a_pied', 'licenciement', 'autre'])
  })
})

describe('nbJoursMiseAPied', () => {
  test('bornes incluses', () => {
    assert.equal(nbJoursMiseAPied('2026-12-05', '2026-12-07'), 3)
    assert.equal(nbJoursMiseAPied('2026-12-05', '2026-12-05'), 1)
    assert.equal(nbJoursMiseAPied('2026-11-29', '2026-12-02'), 4)
  })
  test('date manquante : 0', () => {
    assert.equal(nbJoursMiseAPied('', '2026-12-05'), 0)
  })
})

describe('verifierSanction', () => {
  test('aucun choix : refusé', () => {
    assert.deepEqual(verifierSanction({}), { ok: false, erreur: 'Choisis la sanction.' })
  })
  test('aucune, avertissement, blâme, licenciement : acceptés tels quels', () => {
    for (const sanction of ['aucune', 'avertissement', 'blame', 'licenciement']) {
      assert.deepEqual(verifierSanction({ sanction }), { ok: true, erreur: null })
    }
  })
  test('sanction inconnue : refusée', () => {
    assert.equal(verifierSanction({ sanction: 'amende' }).ok, false)
  })
  test('autre sans texte : refusé', () => {
    assert.deepEqual(verifierSanction({ sanction: 'autre', autre: '  ' }), { ok: false, erreur: 'Écris la sanction décidée.' })
    assert.equal(verifierSanction({ sanction: 'autre', autre: 'Changement de poste' }).ok, true)
  })
  test('mise à pied : dates obligatoires, dans l’ordre, 8 jours au plus', () => {
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-05' }),
      { ok: false, erreur: 'Indique les dates de la mise à pied.' })
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-07', fin: '2026-12-05' }),
      { ok: false, erreur: 'Le dernier jour doit être après le premier.' })
    assert.deepEqual(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-01', fin: '2026-12-09' }),
      { ok: false, erreur: 'Une mise à pied dure 8 jours au plus.' })
    assert.equal(verifierSanction({ sanction: 'mise_a_pied', debut: '2026-12-01', fin: '2026-12-08' }).ok, true)
  })
})

describe('champsSanction', () => {
  const ctx = { userNom: 'Awa RH', maintenant: '2026-12-04T10:00:00.000Z' }
  test('mise à pied : dates gardées, autre vidé', () => {
    assert.deepEqual(champsSanction({ sanction: 'mise_a_pied', debut: '2026-12-05', fin: '2026-12-07', autre: 'x' }, ctx), {
      sanction: 'mise_a_pied', sanction_autre: null, mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07',
      sanction_par_nom: 'Awa RH', sanction_at: '2026-12-04T10:00:00.000Z',
    })
  })
  test('avertissement : pas de dates même si saisies', () => {
    const c = champsSanction({ sanction: 'avertissement', debut: '2026-12-05', fin: '2026-12-07' }, ctx)
    assert.equal(c.mise_a_pied_debut, null)
    assert.equal(c.mise_a_pied_fin, null)
  })
  test('autre : texte nettoyé', () => {
    assert.equal(champsSanction({ sanction: 'autre', autre: '  Changement de poste ' }, ctx).sanction_autre, 'Changement de poste')
  })
})

describe('libelleSanction', () => {
  test('libellés', () => {
    assert.equal(libelleSanction({ sanction: null }), null)
    assert.equal(libelleSanction({ sanction: 'aucune' }), 'Aucune sanction')
    assert.equal(libelleSanction({ sanction: 'blame' }), 'Blâme')
    assert.equal(libelleSanction({ sanction: 'autre', sanction_autre: 'Changement de poste' }), 'Changement de poste')
    assert.equal(libelleSanction({ sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' }),
      'Mise à pied du 05/12 au 07/12 (3 j)')
    assert.equal(libelleSanction({ sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-05' }),
      'Mise à pied le 05/12 (1 j)')
  })
})

describe('joursMiseAPied', () => {
  const sanctions = [
    { travailleur_id: 't1', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-11-29', mise_a_pied_fin: '2026-12-02' },
    { travailleur_id: 't2', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-10', mise_a_pied_fin: '2026-12-10' },
    { travailleur_id: 't1', sanction: 'avertissement', mise_a_pied_debut: null, mise_a_pied_fin: null },
  ]
  test('mise à pied à cheval : coupée au mois', () => {
    assert.deepEqual([...joursMiseAPied(sanctions, 't1', '2026-12-01')], ['2026-12-01', '2026-12-02'])
    assert.deepEqual([...joursMiseAPied(sanctions, 't1', '2026-11-01')], ['2026-11-29', '2026-11-30'])
  })
  test('autre travailleur, autre sanction, liste vide', () => {
    assert.deepEqual([...joursMiseAPied(sanctions, 't3', '2026-12-01')], [])
    assert.deepEqual([...joursMiseAPied(null, 't1', '2026-12-01')], [])
  })
})

describe('miseAPiedDuJour', () => {
  const s = { travailleur_id: 't1', sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' }
  test('dans la période, bornes comprises', () => {
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-05'), s)
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-07'), s)
  })
  test('hors période ou autre travailleur : null', () => {
    assert.equal(miseAPiedDuJour([s], 't1', '2026-12-08'), null)
    assert.equal(miseAPiedDuJour([s], 't2', '2026-12-06'), null)
  })
})
```

- [ ] **Step 2: Lancer le test, il doit échouer**

Run: `node lib/sanctions.test.mjs`
Expected: FAIL `ERR_MODULE_NOT_FOUND` (`lib/sanctions.js`).

- [ ] **Step 3: Écrire `lib/sanctions.js`**

```js
// ──────────────────────────────────────────────────────────────────────────────
// Sanctions décidées à la réponse récupérée d'une demande d'explication.
// Logique pure (aucune base, aucune horloge) : liste, vérification de la
// saisie, libellés, jours de mise à pied (retenus sur la paie).
// Spéc : docs/superpowers/specs/2026-12-04-explication-sanction-design.md
// Tests : lib/sanctions.test.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { bornesMois } from './etatSalaire.js'

export const SANCTIONS = [
  { cle: 'aucune', label: 'Aucune sanction' },
  { cle: 'avertissement', label: 'Avertissement écrit' },
  { cle: 'blame', label: 'Blâme' },
  { cle: 'mise_a_pied', label: 'Mise à pied' },
  { cle: 'licenciement', label: 'Licenciement pour faute' },
  { cle: 'autre', label: 'Autre' },
]
export const MISE_A_PIED_MAX_JOURS = 8

const JOUR_MS = 86400000
const CLES = new Set(SANCTIONS.map(s => s.cle))
const temps = iso => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`)

/** '2026-12-05' → '05/12'. */
export function fmtJourMois(iso) {
  const s = String(iso || '').slice(0, 10)
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : ''
}

/** Nombre de jours d'une mise à pied, bornes comprises (0 si une date manque). */
export function nbJoursMiseAPied(debut, fin) {
  if (!debut || !fin) return 0
  return Math.round((temps(fin) - temps(debut)) / JOUR_MS) + 1
}

/** Saisie du formulaire → { ok, erreur } (erreur en français, prête à afficher). */
export function verifierSanction({ sanction, autre, debut, fin } = {}) {
  const non = erreur => ({ ok: false, erreur })
  if (!sanction) return non('Choisis la sanction.')
  if (!CLES.has(sanction)) return non('Cette sanction n’existe pas.')
  if (sanction === 'autre' && !String(autre || '').trim()) return non('Écris la sanction décidée.')
  if (sanction === 'mise_a_pied') {
    if (!debut || !fin) return non('Indique les dates de la mise à pied.')
    if (temps(fin) < temps(debut)) return non('Le dernier jour doit être après le premier.')
    if (nbJoursMiseAPied(debut, fin) > MISE_A_PIED_MAX_JOURS) return non(`Une mise à pied dure ${MISE_A_PIED_MAX_JOURS} jours au plus.`)
  }
  return { ok: true, erreur: null }
}

/** Champs à écrire sur la demande (saisie déjà vérifiée). */
export function champsSanction({ sanction, autre, debut, fin }, { userNom, maintenant }) {
  const map = sanction === 'mise_a_pied'
  return {
    sanction,
    sanction_autre: sanction === 'autre' ? String(autre || '').trim() : null,
    mise_a_pied_debut: map ? debut : null,
    mise_a_pied_fin: map ? fin : null,
    sanction_par_nom: userNom || null,
    sanction_at: maintenant,
  }
}

/** Libellé court d'une sanction enregistrée, ou null s'il n'y en a pas. */
export function libelleSanction(d) {
  if (!d?.sanction) return null
  if (d.sanction === 'autre') return d.sanction_autre || 'Autre'
  if (d.sanction === 'mise_a_pied') {
    const nb = nbJoursMiseAPied(d.mise_a_pied_debut, d.mise_a_pied_fin)
    const quand = nb === 1
      ? `le ${fmtJourMois(d.mise_a_pied_debut)}`
      : `du ${fmtJourMois(d.mise_a_pied_debut)} au ${fmtJourMois(d.mise_a_pied_fin)}`
    return `Mise à pied ${quand} (${nb} j)`
  }
  return SANCTIONS.find(s => s.cle === d.sanction)?.label || null
}

const estMiseAPied = (s, travailleurId) =>
  s?.travailleur_id === travailleurId && s.sanction === 'mise_a_pied' && s.mise_a_pied_debut && s.mise_a_pied_fin

/** Jours (AAAA-MM-JJ) de mise à pied d'un travailleur compris dans le mois. */
export function joursMiseAPied(sanctions, travailleurId, mois) {
  const { debut, fin } = bornesMois(mois)
  const jours = new Set()
  for (const s of sanctions || []) {
    if (!estMiseAPied(s, travailleurId)) continue
    for (let t = temps(s.mise_a_pied_debut); t <= temps(s.mise_a_pied_fin); t += JOUR_MS) {
      const d = new Date(t).toISOString().slice(0, 10)
      if (d >= debut && d <= fin) jours.add(d)
    }
  }
  return jours
}

/** La mise à pied en cours ce jour-là pour ce travailleur, ou null. */
export function miseAPiedDuJour(sanctions, travailleurId, date) {
  const jour = String(date || '').slice(0, 10)
  return (sanctions || []).find(s => estMiseAPied(s, travailleurId)
    && String(s.mise_a_pied_debut).slice(0, 10) <= jour && jour <= String(s.mise_a_pied_fin).slice(0, 10)) || null
}
```

- [ ] **Step 4: Lancer le test, il doit passer**

Run: `node lib/sanctions.test.mjs`
Expected: PASS, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/sanctions.js lib/sanctions.test.mjs
git commit -m "feat(explication): logique des sanctions (liste, vérification, libellés, jours de mise à pied)"
```

---

### Task 3: Retenue de la mise à pied sur la paie

**Files:**
- Modify: `lib/etatSalaire.js` (`ligneEtat`, `construireEtat`)
- Modify: `lib/paieAdministration.js` (`ligneAdministration`, `construireEtatAdministration`)
- Modify: `lib/paieDb.js` (`preparerEtat`)
- Modify: `components/salaires/DetailEtat.js:107`, `components/salaires/FeuilleLigne.js:80-82`
- Test: `lib/etatSalaire.test.mjs`, `lib/paieAdministration.test.mjs`

**Interfaces:**
- Consumes: `joursMiseAPied(sanctions, travailleurId, mois): Set<string>` (Task 2).
- Produces: `ligneEtat({ …, miseAPied: Set })`, `construireEtat({ …, miseAPied: { [travailleur_id]: Set } })`, `ligneAdministration({ …, miseAPied: Set })`, `construireEtatAdministration({ …, miseAPied })` ; champ `jours_mise_a_pied: number` sur chaque ligne.

- [ ] **Step 1: Ajouter les tests qui échouent**

À la fin de `lib/etatSalaire.test.mjs` :

```js
describe('ligneEtat — mise à pied', () => {
  const trav = { id: 't1', nom: 'Koffi', type_contrat: 'CDD', salaire_journalier: 3000, jour_repos: 7 }
  const map = new Set(['2026-11-03', '2026-11-04'])
  test('jour pointé pendant la mise à pied : pas dû, compté en absence, payé = trop versé', () => {
    const presences = [pres('t1', '2026-11-02', 3000), pres('t1', '2026-11-03', 3000)]
    const l = ligneEtat({ trav, presences, paiesGerant: [], mois: MOIS, miseAPied: map })
    assert.equal(l.jours_pointes, 1)
    assert.equal(l.du, 3000)
    assert.equal(l.jours_mise_a_pied, 2)
    assert.equal(l.absences_non_justifiees, 25 - 1)
    assert.equal(l.deja_verse, 6000)
    assert.equal(l.trop_verse, 3000)
  })
  test('une absence justifiée par la RH ne couvre pas un jour de mise à pied', () => {
    const saisies = { ...saisiesVides(), absences_justifiees: [{ date: '2026-11-03', motif: 'Maladie' }] }
    const l = ligneEtat({ trav, presences: [], paiesGerant: [], mois: MOIS, saisies, miseAPied: map })
    assert.equal(l.absences_non_justifiees, 25)
  })
  test('sans mise à pied : jours_mise_a_pied = 0', () => {
    const l = ligneEtat({ trav, presences: [], paiesGerant: [], mois: MOIS })
    assert.equal(l.jours_mise_a_pied, 0)
  })
  test('construireEtat transmet la mise à pied du bon travailleur', () => {
    const lignes = construireEtat({
      travailleurs: [trav], presences: [pres('t1', '2026-11-03', 0)], paiesGerant: [], mois: MOIS,
      miseAPied: { t1: map },
    })
    assert.equal(lignes[0].jours_pointes, 0)
    assert.equal(lignes[0].jours_mise_a_pied, 2)
  })
})
```

À la fin de `lib/paieAdministration.test.mjs` :

```js
test('ligneAdministration : mise à pied ajoutée aux absences retenues, sans doublon', () => {
  const saisies = {
    absences_justifiees: [], elements_variables: [], avances: [],
    absences_retenues: [{ date: '2026-11-03', motif: 'Absent' }],
  }
  const l = ligneAdministration({ trav: rh, mois: MOIS, saisies, miseAPied: new Set(['2026-11-03', '2026-11-04']) })
  assert.equal(l.absences_non_justifiees, 2)
  assert.equal(l.jours_pointes, 23)
  assert.equal(l.du, 230000)
  assert.equal(l.jours_mise_a_pied, 2)
})

test('construireEtatAdministration transmet la mise à pied', () => {
  const lignes = construireEtatAdministration({ travailleurs: [rh], mois: MOIS, miseAPied: { t1: new Set(['2026-11-03']) } })
  assert.equal(lignes[0].jours_mise_a_pied, 1)
  assert.equal(lignes[0].jours_pointes, 24)
})
```

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `node lib/etatSalaire.test.mjs; node lib/paieAdministration.test.mjs`
Expected: FAIL (`jours_mise_a_pied` undefined, jours pointés non retirés).

- [ ] **Step 3: Modifier `ligneEtat` et `construireEtat` (`lib/etatSalaire.js`)**

Remplacer la signature et le début du calcul :

```js
 * @param {object} [e.saisies]    saisies RH (fusionnerSaisies)
 * @param {Set}    [e.miseAPied]  jours de mise à pied du mois (lib/sanctions.js) : jamais dus
 */
export function ligneEtat({ trav, presences, paiesGerant, mois, finContrat = null, saisies = saisiesVides(), miseAPied = new Set() }) {
  const finActivite = [trav.archived_at, finContrat].filter(Boolean).map(d => String(d).slice(0, 10)).sort()[0] || null
  const attendus = joursAttendus({ dateEmbauche: trav.date_embauche, finActivite, jourRepos: trav.jour_repos }, mois)
  // Mise à pied : jours retirés des jours dus même s'ils ont été pointés, et
  // impossibles à justifier ; ils restent des absences (retirées du bulletin).
  const pointes = new Set([...joursPointes(presences, trav.id)].filter(d => !miseAPied.has(d)))
  const justifiees = new Set((saisies.absences_justifiees || []).map(a => a.date).filter(d => !miseAPied.has(d)))
  const absences = attendus.filter(d => !pointes.has(d) && !justifiees.has(d)).length
```

Dans l'objet renvoyé, après `absences_non_justifiees: absences,` puis `...saisies,` ajouter :

```js
    jours_mise_a_pied: attendus.filter(d => miseAPied.has(d)).length,
```

Dans `construireEtat`, signature et appel :

```js
export function construireEtat({ travailleurs, presences, paiesGerant, mois, anciennes = [], finsContrat = {}, miseAPied = {} }) {
  const parTrav = Object.fromEntries((anciennes || []).map(l => [l.travailleur_id, l]))
  return (travailleurs || [])
    .map(trav => ligneEtat({
      trav, presences, paiesGerant, mois,
      finContrat: finsContrat[trav.id] || null,
      saisies: fusionnerSaisies(parTrav[trav.id]),
      miseAPied: miseAPied[trav.id] || new Set(),
    }))
```

(Le reste de la fonction est inchangé.)

- [ ] **Step 4: Modifier `ligneAdministration` et `construireEtatAdministration` (`lib/paieAdministration.js`)**

```js
/**
 * Une ligne d'état pour un salarié de l'administration.
 * @param {{trav: object, mois: string, finContrat?: string|null, saisies?: object, miseAPied?: Set}} e
 */
export function ligneAdministration({ trav, mois, finContrat = null, saisies = saisiesAdministration(), miseAPied = new Set() }) {
  const finActivite = [trav.archived_at, finContrat].filter(Boolean).map(d => String(d).slice(0, 10)).sort()[0] || null
  const attendus = joursAttendus({ dateEmbauche: trav.date_embauche, finActivite, jourRepos: trav.jour_repos }, mois)
  const complets = joursAttendus({ dateEmbauche: null, finActivite: null, jourRepos: trav.jour_repos }, mois).length
  const dansLeMois = new Set(attendus)
  // Mise à pied : retenue comme une absence non payée (sans doublon avec une saisie RH).
  const retenues = new Set([...(saisies.absences_retenues || []).map(a => a.date), ...miseAPied].filter(d => dansLeMois.has(d)))
```

Dans l'objet renvoyé, après `absences_non_justifiees: retenues.size,` ajouter :

```js
    jours_mise_a_pied: attendus.filter(d => miseAPied.has(d)).length,
```

Et :

```js
export function construireEtatAdministration({ travailleurs, mois, anciennes = [], finsContrat = {}, miseAPied = {} }) {
  const parTrav = Object.fromEntries((anciennes || []).map(l => [l.travailleur_id, l]))
  return (travailleurs || [])
    .map(trav => ligneAdministration({
      trav, mois, finContrat: finsContrat[trav.id] || null,
      saisies: saisiesAdministration(parTrav[trav.id]), miseAPied: miseAPied[trav.id] || new Set(),
    }))
```

- [ ] **Step 5: Lancer les tests**

Run: `node lib/etatSalaire.test.mjs; node lib/paieAdministration.test.mjs`
Expected: PASS, 0 fail (anciens tests compris).

- [ ] **Step 6: Charger les mises à pied dans `preparerEtat` (`lib/paieDb.js`)**

Import en tête (avec les autres imports de `./…`) :

```js
import { joursMiseAPied } from './sanctions'
```

Juste après le calcul de `finsContrat` (boucle `for (const id of ids)`), ajouter :

```js
  // Mises à pied qui touchent le mois : jours retenus sur la paie.
  const { data: mises, error: e5 } = await supabase.from('demandes_explication')
    .select('travailleur_id, sanction, mise_a_pied_debut, mise_a_pied_fin')
    .eq('sanction', 'mise_a_pied')
    .in('travailleur_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    .lte('mise_a_pied_debut', fin)
    .gte('mise_a_pied_fin', debut)
  erreur(e5, 'Les mises à pied n\'ont pas pu être lues.')
  const miseAPied = Object.fromEntries(ids.map(id => [id, joursMiseAPied(mises || [], id, mois)]))
```

Puis passer `miseAPied` aux deux constructeurs :

```js
  const lignes = admin
    ? construireEtatAdministration({ travailleurs, mois, anciennes: anciennesAvecSaisies, finsContrat, miseAPied })
    : construireEtat({
      travailleurs,
      presences: dedupPresences(presencesBrutes),
      paiesGerant: rattacherPaiesGerant(paiesBrutes, travailleurs),
      mois,
      anciennes: anciennesAvecSaisies,
      finsContrat,
      miseAPied,
    })
```

- [ ] **Step 7: Afficher « dont N j de mise à pied »**

`components/salaires/DetailEtat.js` ligne 107, remplacer par :

```jsx
                {l.jours_pointes} j {admin ? 'payés' : 'pointés'} · {l.absences_non_justifiees} absence(s){l.jours_mise_a_pied ? ` dont ${l.jours_mise_a_pied} j de mise à pied` : ''} · dû {F(l.du)} · versé {F(l.deja_verse)}
```

`components/salaires/FeuilleLigne.js` lignes 80-82, remplacer le `sous` par :

```jsx
      sous={`${administration
        ? `${ligne.jours_pointes} jours payés · ${ligne.absences_non_justifiees} absence(s) non payée(s)`
        : `${ligne.jours_pointes} jours pointés · ${ligne.absences_non_justifiees} absence(s) non justifiée(s)`}${ligne.jours_mise_a_pied ? ` dont ${ligne.jours_mise_a_pied} j de mise à pied` : ''} · reste ${F(ligne.reste_a_payer)}`}>
```

- [ ] **Step 8: Tous les tests + lint**

Run: `for f in lib/*.test.mjs; do node "$f" >/dev/null 2>&1 || echo "ECHEC $f"; done; npm run lint 2>&1 | tail -2`
Expected: aucune ligne ECHEC ; `0 errors`.

- [ ] **Step 9: Commit**

```bash
git add lib/etatSalaire.js lib/etatSalaire.test.mjs lib/paieAdministration.js lib/paieAdministration.test.mjs lib/paieDb.js components/salaires/DetailEtat.js components/salaires/FeuilleLigne.js
git commit -m "feat(paie): jours de mise à pied retenus sur l'état de salaire et l'administration"
```

---

### Task 4: Lettre de sanction (texte pur + PDF)

**Files:**
- Create: `lib/lettreSanction.js`
- Test: `lib/lettreSanction.test.mjs`
- Modify: `lib/pdfDocuments.js` (extraction des morceaux communs + `genererPdfSanction`)

**Interfaces:**
- Consumes: `libelleSanction`, `nbJoursMiseAPied` (Task 2).
- Produces:
  - `lettreSanctionPossible(d): boolean` (sanction présente et ≠ 'aucune')
  - `objetLettreSanction(d): string`
  - `corpsLettreSanction(d): string` (HTML, valeurs échappées)
  - `genererPdfSanction({ demande, restaurantNom }): Promise<{ success: boolean }>` dans `lib/pdfDocuments.js`

- [ ] **Step 1: Écrire les tests qui échouent**

```js
// node lib/lettreSanction.test.mjs
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { corpsLettreSanction, lettreSanctionPossible, objetLettreSanction } from './lettreSanction.js'

const base = {
  travailleur_nom: 'Koffi <Yao>', motif: 'Retard répété', description: 'Trois retards',
  envoyee_at: '2026-11-20T09:00:00Z', created_at: '2026-11-19T09:00:00Z', reponse_recuperee_at: '2026-11-24T09:00:00Z',
}

describe('lettreSanctionPossible', () => {
  test('pas de lettre sans sanction ni pour « Aucune sanction »', () => {
    assert.equal(lettreSanctionPossible({ ...base, sanction: null }), false)
    assert.equal(lettreSanctionPossible({ ...base, sanction: 'aucune' }), false)
    assert.equal(lettreSanctionPossible({ ...base, sanction: 'blame' }), true)
  })
})

describe('objetLettreSanction', () => {
  test('objet avec le libellé', () => {
    assert.equal(objetLettreSanction({ ...base, sanction: 'avertissement' }), 'Notification de sanction disciplinaire — Avertissement écrit')
  })
})

describe('corpsLettreSanction', () => {
  test('rappel de la demande, de la réponse et échappement', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'avertissement' })
    assert.match(h, /20 novembre 2026/)
    assert.match(h, /24 novembre 2026/)
    assert.match(h, /Retard répété/)
    assert.match(h, /dossier personnel/)
    assert.doesNotMatch(h, /<Yao>/)
  })
  test('mise à pied : dates, nombre de jours, reprise le lendemain', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' })
    assert.match(h, /5 décembre 2026/)
    assert.match(h, /7 décembre 2026/)
    assert.match(h, /3 jours/)
    assert.match(h, /8 décembre 2026/)
    assert.match(h, /ne vous sera pas versé/)
  })
  test('licenciement : pas de calcul de préavis, renvoi à la RH', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'licenciement' })
    assert.match(h, /licenciement pour faute/)
    assert.match(h, /ressources humaines/)
  })
  test('autre : le texte saisi', () => {
    assert.match(corpsLettreSanction({ ...base, sanction: 'autre', sanction_autre: 'Changement de poste' }), /Changement de poste/)
  })
})
```

- [ ] **Step 2: Lancer le test, il doit échouer**

Run: `node lib/lettreSanction.test.mjs`
Expected: FAIL `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: Écrire `lib/lettreSanction.js`**

```js
// ──────────────────────────────────────────────────────────────────────────────
// Texte de la lettre de notification de sanction (HTML, logique pure).
// L'en-tête, la signature et l'accusé de réception viennent de
// lib/pdfDocuments.js (communs avec la demande d'explication).
// La lettre de licenciement est un MODÈLE à faire relire par un juriste :
// ni préavis ni indemnités ne sont calculés.
// Tests : lib/lettreSanction.test.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { libelleSanction, nbJoursMiseAPied } from './sanctions.js'

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const champ = s => `<span class="champ">${esc(s)}</span>`

function dateLongue(iso) {
  const s = String(iso || '').slice(0, 10)
  if (!s) return '…………'
  return new Date(`${s}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function lendemain(iso) {
  const t = Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`) + 86400000
  return new Date(t).toISOString().slice(0, 10)
}

const DOSSIER = '<p>Cette sanction est versée à votre dossier personnel. Nous vous rappelons qu’en cas de renouvellement de tels faits, une sanction plus lourde pourra être prise à votre encontre.</p>'

export function lettreSanctionPossible(d) {
  return !!d?.sanction && d.sanction !== 'aucune'
}

export function objetLettreSanction(d) {
  return `Notification de sanction disciplinaire — ${libelleSanction(d) || ''}`
}

function decision(d) {
  if (d.sanction === 'mise_a_pied') {
    const nb = nbJoursMiseAPied(d.mise_a_pied_debut, d.mise_a_pied_fin)
    return `<p>Vous êtes mis(e) à pied du ${champ(dateLongue(d.mise_a_pied_debut))} au ${champ(dateLongue(d.mise_a_pied_fin))} inclus,
      soit ${champ(`${nb} jour${nb > 1 ? 's' : ''}`)}. Pendant cette période, vous ne devez pas vous présenter à votre poste
      et votre salaire de ces jours ne vous sera pas versé. Vous reprendrez votre service le ${champ(dateLongue(lendemain(d.mise_a_pied_fin)))}.</p>${DOSSIER}`
  }
  if (d.sanction === 'licenciement') {
    return '<p>Les faits qui vous sont reprochés rendent impossible la poursuite de votre contrat de travail. Nous vous notifions en conséquence votre licenciement pour faute. Les modalités de votre départ (préavis éventuel, sommes dues, certificat de travail) vous seront précisées par la Direction des ressources humaines.</p>'
  }
  if (d.sanction === 'autre') return `<p>${esc(d.sanction_autre)}</p>${DOSSIER}`
  return DOSSIER
}

/** Corps de la lettre (entre l'objet et la signature). */
export function corpsLettreSanction(d) {
  const faits = [d.motif, d.description].filter(Boolean).map(esc).join(' — ')
  return `
  <p>Madame, Monsieur ${champ(d.travailleur_nom)},</p>
  <p>Par lettre du ${champ(dateLongue(d.envoyee_at || d.created_at))}, nous vous avons demandé de vous expliquer sur les faits suivants :</p>
  <div class="faits">${faits || '…………'}</div>
  <p>Vos explications ont été reçues le ${champ(dateLongue(d.reponse_recuperee_at))}. Après examen, nous avons décidé de prendre à votre encontre la sanction disciplinaire suivante :</p>
  <div class="decision">${esc(libelleSanction(d))}</div>
  ${decision(d)}
  <p>Cette décision est prise conformément aux dispositions du Code du travail et du règlement intérieur en vigueur.</p>
  <p>Veuillez agréer, Madame, Monsieur ${champ(d.travailleur_nom)}, l’expression de nos salutations distinguées.</p>`
}
```

- [ ] **Step 4: Lancer le test, il doit passer**

Run: `node lib/lettreSanction.test.mjs`
Expected: PASS.

- [ ] **Step 5: Extraire les morceaux communs dans `lib/pdfDocuments.js`**

Au-dessus de `genererPdfExplication`, ajouter ces fonctions ; leur contenu est **déplacé tel quel** depuis le gabarit HTML de `genererPdfExplication` (même CSS, mêmes blocs), plus la règle `.decision` :

```js
// ─── Morceaux communs aux lettres (demande d'explication, sanction) ─────────────
function styleLettre(m) {
  return `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Times New Roman', Georgia, serif; font-size: 12.5px; color: #111; line-height: 1.5; background: #fff; }
  .page { padding: 34px 40px; }
  .entete { display: flex; align-items: center; gap: 16px; border-bottom: 3px solid ${m.accent}; padding-bottom: 14px; margin-bottom: 6px; }
  .entete img { height: 74px; width: auto; object-fit: contain; }
  .entete .soc { flex: 1; }
  .entete .soc .nom { font-size: 17px; font-weight: 700; color: ${m.accent}; letter-spacing: 0.3px; }
  .entete .soc .ligne { font-size: 11px; color: #333; margin-top: 2px; }
  .dotted { color: #444; }
  .date-lieu { text-align: right; margin: 14px 0 4px; }
  .ref { font-size: 12px; margin-bottom: 14px; }
  .bloc { margin-bottom: 12px; }
  .bloc .l { margin-bottom: 3px; }
  .champ { font-weight: 700; }
  .objet { text-align: center; font-weight: 700; text-decoration: underline; text-transform: uppercase; letter-spacing: 0.5px; margin: 16px 0; font-size: 13.5px; }
  p { text-align: justify; margin-bottom: 11px; }
  .faits { border: 1px solid #999; border-left: 4px solid ${m.accent}; background: #faf9f7; padding: 12px 14px; margin: 6px 0 14px; min-height: 60px; }
  .decision { border: 1.5px solid ${m.accent}; background: #faf9f7; padding: 10px 14px; margin: 6px 0 14px; font-weight: 700; text-align: center; text-transform: uppercase; }
  .signature { margin-top: 22px; }
  .cachet { margin: 6px 0 2px; }
  .cachet img { max-height: 78px; max-width: 210px; }
  .accuse { border: 1.5px dashed #777; border-radius: 6px; padding: 14px 16px; margin-top: 26px; }
  .accuse .titre { font-weight: 700; text-transform: uppercase; font-size: 11.5px; letter-spacing: 0.5px; margin-bottom: 8px; }
  .accuse .l { margin-bottom: 7px; font-size: 12px; }`
}

function enteteLettre(m, restaurantNom) {
  return `
  <div class="entete">
    <img src="${m.logo}" alt="logo" />
    <div class="soc">
      <div class="nom">${esc(m.societe)}</div>
      ${restaurantNom ? `<div class="ligne">Établissement : ${esc(restaurantNom)}</div>` : ''}
      <div class="ligne">${m.adresse ? esc(m.adresse) : `Adresse : <span class="dotted">${POINTILLES}</span>`}</div>
      <div class="ligne">${m.contact ? esc(m.contact) : `Contact : <span class="dotted">${POINTILLES}</span>`}</div>
    </div>
  </div>`
}

function destinataireLettre({ travailleurNom, poste, restaurantNom }) {
  return `
  <div class="bloc">
    <div class="l"><span class="champ">Destinataire :</span></div>
    <div class="l">Nom et prénoms : <span class="champ">${esc(travailleurNom)}</span></div>
    <div class="l">Fonction / Poste : ${poste ? `<span class="champ">${esc(poste)}</span>` : `<span class="dotted">${POINTILLES}</span>`}</div>
    <div class="l">Matricule : <span class="dotted">………………</span>&nbsp;&nbsp;&nbsp;Site d'affectation : <span class="champ">${esc(restaurantNom || '')}</span></div>
  </div>`
}

function signatureEtAccuse(m, cachet) {
  return `
  <div class="signature">
    <div>Pour l'employeur,</div>
    ${cachet ? `<div class="cachet"><img src="${cachet}" alt="Cachet ${esc(m.nom)}"></div>` : ''}
    <div style="margin-top:6px">Nom, qualité et signature : <span class="dotted">${POINTILLES}</span></div>
  </div>

  <div class="accuse">
    <div class="titre">Accusé de réception du salarié</div>
    <div class="l">Reçu le <span class="dotted">……………</span> à <span class="dotted">………</span> heures.</div>
    <div class="l">Nom, signature du salarié : <span class="dotted">${POINTILLES}</span></div>
    <div class="l">Nom, signature du(des) témoin(s) / délégué(s) du personnel (si applicable) : <span class="dotted">${POINTILLES}</span></div>
  </div>`
}
```

Dans `genererPdfExplication`, remplacer le contenu de `<style>…</style>` par `${styleLettre(m)}`, le bloc `<div class="entete">…</div>` par `${enteteLettre(m, restaurantNom)}`, le bloc `<div class="bloc">…</div>` du destinataire par `${destinataireLettre({ travailleurNom, poste, restaurantNom })}`, et les blocs `signature` + `accuse` par `${signatureEtAccuse(m, cachet)}`. Le texte de la lettre (date, réf., objet, paragraphes) ne change pas.

- [ ] **Step 6: Ajouter `genererPdfSanction` à la fin de `lib/pdfDocuments.js`**

Import en tête :

```js
import { corpsLettreSanction, objetLettreSanction } from './lettreSanction'
```

Fonction :

```js
// ─── Notification de sanction disciplinaire ────────────────────────────────────
export async function genererPdfSanction({ demande, restaurantNom }) {
  const m = marquePourResto(restaurantNom)
  const cachet = cachetPourResto(restaurantNom)
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Sanction — ${esc(demande.travailleur_nom)}</title>
<style>${styleLettre(m)}</style>
</head>
<body>
<div class="page">
  ${enteteLettre(m, restaurantNom)}
  <div class="date-lieu">Abidjan, le ${fmtDateLongue(demande.sanction_at)}</div>
  <div class="ref">Réf. : N° <span class="dotted">………</span> /SD/${esc(m.sigle)}/<span class="dotted">………</span></div>
  ${destinataireLettre({ travailleurNom: demande.travailleur_nom, poste: demande.travailleur_poste, restaurantNom })}
  <div class="objet">Objet : ${esc(objetLettreSanction(demande))}</div>
  ${corpsLettreSanction(demande)}
  ${signatureEtAccuse(m, cachet)}
</div>
</body>
</html>`
  return exporterPdf(html, `sanction_${(demande.travailleur_nom || 'travailleur').replace(/\s+/g, '_')}.pdf`, 'Lettre de sanction')
}
```

- [ ] **Step 7: Tests + lint + contrôle de la lettre d'explication inchangée**

Run: `for f in lib/*.test.mjs; do node "$f" >/dev/null 2>&1 || echo "ECHEC $f"; done; npm run lint 2>&1 | tail -2; git diff --stat lib/pdfDocuments.js`
Expected: aucune ligne ECHEC, `0 errors`. Relire le diff de `genererPdfExplication` : seuls les blocs déplacés ont changé (le CSS commun ajoute seulement `.decision`).

- [ ] **Step 8: Commit**

```bash
git add lib/lettreSanction.js lib/lettreSanction.test.mjs lib/pdfDocuments.js
git commit -m "feat(explication): lettre de notification de sanction en PDF (gabarit commun avec la demande)"
```

---

### Task 5: Fenêtre « Réponse récupérée » avec photo et sanction (direction / RH)

**Files:**
- Create: `components/demandes/FeuilleReponse.js`
- Modify: `app/demandes-explication-admin.js` (état local, `confirmerReponse`, `renderActions`, la `Feuille` « Réponse récupérée »)
- Modify: `lib/notifications.js` (ajout `envoyerNotifSanction`)

**Interfaces:**
- Consumes: `SANCTIONS`, `verifierSanction`, `champsSanction`, `nbJoursMiseAPied`, `libelleSanction` (Task 2) ; `lettreSanctionPossible` (Task 4) ; `genererPdfSanction({ demande, restaurantNom })` (Task 4).
- Produces: `<FeuilleReponse visible demande saving styles colors accent onFermer onConfirmer />` où `onConfirmer({ note, photo, sanction, autre, debut, fin })` ; `envoyerNotifSanction(travailleurNom, libelle, restaurantId): Promise<void>`.

- [ ] **Step 1: Ajouter `envoyerNotifSanction` dans `lib/notifications.js`** (juste après `envoyerNotifExplicationStatut`)

```js
// ─── Événement : Sanction décidée sur une demande d'explication → gérants du resto ─
export async function envoyerNotifSanction(travailleurNom, libelle, restaurantId) {
  try {
    const userIds = await _resolveUserIds([], ['gerant'], restaurantId)
    await _envoyerPush(userIds, '⚖️ Sanction décidée', `${travailleurNom} : ${libelle}`, { screen: 'demandes-explication' })
  } catch (_) {}
}
```

- [ ] **Step 2: Écrire `components/demandes/FeuilleReponse.js`**

```jsx
// ──────────────────────────────────────────────────────────────────────────────
// « Réponse récupérée » : note et photo facultatives, sanction obligatoire.
// La vérification est celle de lib/sanctions.js (doublée par les CHECK SQL).
// ──────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'
import { Image, Text, TouchableOpacity, View } from 'react-native'

import ChampDate from '../ChampDate'
import { Bouton, Champ, Feuille, Libelle, Puces } from '../ui/EcranModerne'
import { miniature } from '../../lib/miniature'
import { estPhotoEnAttente } from '../../lib/photoQueue'
import { MISE_A_PIED_MAX_JOURS, SANCTIONS, nbJoursMiseAPied, verifierSanction } from '../../lib/sanctions'
import { usePhoto } from '../../lib/usePhoto'

const VIDE = { note: '', photo: null, sanction: null, autre: '', debut: '', fin: '' }

export default function FeuilleReponse({ visible, demande, saving, styles, colors, accent, onFermer, onConfirmer }) {
  const { prendrePhoto, choisirPhoto } = usePhoto()
  const [f, setF] = useState(VIDE)
  const [photoEnCours, setPhotoEnCours] = useState(false)
  const [erreurPhoto, setErreurPhoto] = useState(null)

  useEffect(() => { if (visible) { setF(VIDE); setErreurPhoto(null) } }, [visible, demande?.id])

  const maj = champs => setF(prev => ({ ...prev, ...champs }))
  const verif = verifierSanction(f)
  const nbJours = nbJoursMiseAPied(f.debut, f.fin)

  async function ajouterPhoto(source) {
    setPhotoEnCours(true)
    setErreurPhoto(null)
    try {
      const url = source === 'galerie' ? await choisirPhoto('reponses_explication') : await prendrePhoto('reponses_explication')
      if (!url) return
      if (estPhotoEnAttente(url)) {
        setErreurPhoto("Pas de connexion : la photo n'est pas partie. Reprends-la quand le réseau revient.")
        return
      }
      maj({ photo: url })
    } finally {
      setPhotoEnCours(false)
    }
  }

  return (
    <Feuille visible={visible} titre="Réponse récupérée" sous={demande?.travailleur_nom || null} styles={styles} onFermer={onFermer}>
      <Libelle styles={styles}>Note sur la réponse (facultatif)</Libelle>
      <Champ styles={styles} colors={colors} multiline placeholder="Ce que dit le travailleur…"
        value={f.note} onChangeText={note => maj({ note })} />

      <Libelle styles={styles}>Photo de la réponse (facultatif)</Libelle>
      {f.photo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <Image source={{ uri: miniature(f.photo, 72) }} style={{ width: 72, height: 72, borderRadius: 10 }} />
          <TouchableOpacity onPress={() => maj({ photo: null })} hitSlop={10}>
            <Text style={{ color: '#C2462B', fontWeight: '700' }}>Retirer la photo</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <Bouton label={photoEnCours ? 'Envoi…' : '📷 Appareil'} couleur={accent} variante="contour" flex styles={styles}
            onPress={() => ajouterPhoto('appareil')} disabled={photoEnCours} />
          <Bouton label="🖼️ Galerie" couleur={accent} variante="contour" flex styles={styles}
            onPress={() => ajouterPhoto('galerie')} disabled={photoEnCours} />
        </View>
      )}
      {erreurPhoto ? <Text style={[styles.hint, { color: '#C2462B', marginTop: -6 }]}>{erreurPhoto}</Text> : null}

      <Libelle styles={styles}>Sanction décidée (obligatoire)</Libelle>
      <View style={{ marginBottom: 12 }}>
        <Puces styles={styles} petit actif={f.sanction}
          elements={SANCTIONS.map(s => ({ cle: s.cle, label: s.label }))}
          onChoisir={sanction => maj({ sanction })} />
      </View>

      {f.sanction === 'mise_a_pied' && (
        <View>
          <ChampDate label="Premier jour" valeur={f.debut} couleur={accent}
            onChange={debut => maj({ debut, fin: f.fin && f.fin < debut ? '' : f.fin })} />
          <ChampDate label="Dernier jour" valeur={f.fin} couleur={accent} minDate={f.debut || undefined}
            onChange={fin => maj({ fin })} />
          <Text style={[styles.hint, { marginBottom: 12 }]}>
            {nbJours > 0 ? `${nbJours} jour${nbJours > 1 ? 's' : ''} sans salaire · ` : ''}{MISE_A_PIED_MAX_JOURS} jours au plus · retenus sur la paie
          </Text>
        </View>
      )}

      {f.sanction === 'autre' && (
        <Champ styles={styles} colors={colors} placeholder="Ex : changement de poste" value={f.autre} onChangeText={autre => maj({ autre })} />
      )}

      <Bouton label={saving ? '…' : '✅ Confirmer'} variante="plein" couleur="#3B8D2F" grand styles={styles}
        onPress={() => onConfirmer(f)} disabled={saving || photoEnCours || !verif.ok} />
      {!verif.ok ? <Text style={styles.hint}>{verif.erreur}</Text> : null}
    </Feuille>
  )
}
```

- [ ] **Step 3: Brancher la feuille dans `app/demandes-explication-admin.js`**

Imports (remplacer la ligne `genererPdfExplication` et ajouter) :

```js
import FeuilleReponse from '../components/demandes/FeuilleReponse'
import { lettreSanctionPossible } from '../lib/lettreSanction'
import { envoyerNotifExplicationStatut, envoyerNotifSanction } from '../lib/notifications'
import { genererPdfExplication, genererPdfSanction } from '../lib/pdfDocuments'
import { champsSanction, libelleSanction, verifierSanction } from '../lib/sanctions'
```

Supprimer l'état `noteReponse` (`const [noteReponse, setNoteReponse] = useState('')`).

Remplacer le bloc « ── Réponse récupérée ── » par :

```js
  // ── Réponse récupérée : note, photo, sanction obligatoire ──
  function ouvrirReponse(d) { setDemandeEnCours(d); setShowReponse(true) }
  async function confirmerReponse(saisie) {
    const verif = verifierSanction(saisie)
    if (!verif.ok) return Alert.alert('Sanction incomplète', verif.erreur)
    const d = demandeEnCours
    const maintenant = new Date().toISOString()
    const sanction = champsSanction(saisie, { userNom, maintenant })
    setSaving(true)
    const { error } = await supabase.from('demandes_explication').update({
      statut: 'reponse_recuperee', reponse_recuperee_par: userNom, reponse_recuperee_at: maintenant,
      reponse_note: saisie.note.trim() || null, reponse_photo_url: saisie.photo || null, ...sanction,
    }).eq('id', d.id)
    setSaving(false)
    if (error) return Alert.alert('Non enregistré', "La réponse n'a pas été enregistrée. Vérifie ta connexion et réessaie.")
    const libelle = libelleSanction(sanction)
    journaliser({ action: 'explication_sanction', details: `${d.travailleur_nom} — ${libelle}`, userId, restaurantId: d.restaurant_id }).catch(() => {})
    creerNotification({
      type: 'explication_sanction', titre: '⚖️ Sanction décidée',
      message: `${d.travailleur_nom} : ${libelle} — par ${userNom}`,
      restaurant_id: d.restaurant_id, cible_role: ['gerant'], created_by: userId, screen: 'demandes-explication',
    }).catch(() => {})
    envoyerNotifSanction(d.travailleur_nom, libelle, d.restaurant_id).catch(() => {})
    setShowReponse(false); setDemandeEnCours(null); charger()
  }

  async function imprimerSanction(d) {
    const restoNom = restaurants.find(r => r.id === d.restaurant_id)?.nom || ''
    try { await genererPdfSanction({ demande: d, restaurantNom: restoNom }) } catch (_e) { Alert.alert('Erreur', 'Impossible de générer la lettre') }
  }
```

Dans `renderActions`, remplacer la branche `['relancee', 'reponse_recuperee']` par :

```jsx
    if (['relancee', 'reponse_recuperee'].includes(d.statut)) {
      return (
        <View style={styles.actions}>
          <Bouton label="📄 Imprimer le PDF" variante="contour" couleur={accent} flex styles={styles} onPress={() => imprimerPdf(d)} />
          {lettreSanctionPossible(d)
            ? <Bouton label="📄 Lettre de sanction" variante="plein" couleur="#7A1E1E" flex styles={styles} onPress={() => imprimerSanction(d)} />
            : null}
        </View>
      )
    }
```

Remplacer la `Feuille` « Réponse récupérée » (bloc `{/* Réponse récupérée */}` jusqu'au `</Feuille>` correspondant) par :

```jsx
      {/* Réponse récupérée : note, photo, sanction */}
      <FeuilleReponse visible={showReponse} demande={demandeEnCours} saving={saving}
        styles={styles} colors={colors} accent={accent}
        onFermer={() => { setShowReponse(false); setDemandeEnCours(null) }}
        onConfirmer={confirmerReponse} />
```

- [ ] **Step 4: Lint + tests**

Run: `npm run lint 2>&1 | tail -2; for f in lib/*.test.mjs; do node "$f" >/dev/null 2>&1 || echo "ECHEC $f"; done`
Expected: `0 errors`, aucune ligne ECHEC. Vérifier qu'aucun `noteReponse` ne reste : `grep -n noteReponse app/demandes-explication-admin.js` → rien.

- [ ] **Step 5: Commit**

```bash
git add components/demandes/FeuilleReponse.js app/demandes-explication-admin.js lib/notifications.js
git commit -m "feat(explication): photo facultative et sanction obligatoire à la réponse récupérée, gérants prévenus"
```

---

### Task 6: Carte commune et écran du gérant

**Files:**
- Modify: `components/demandes/Cartes.js` (`CarteExplication`)
- Modify: `app/demandes-explication.js` (bouton lettre)

**Interfaces:**
- Consumes: `libelleSanction` (Task 2), `lettreSanctionPossible` (Task 4), `genererPdfSanction` (Task 4), `miniature`.

- [ ] **Step 1: Afficher sanction et photo sur la carte (`components/demandes/Cartes.js`)**

Imports :

```js
import { Image, Text, TouchableOpacity, View } from 'react-native'
import { miniature } from '../../lib/miniature'
import { libelleSanction } from '../../lib/sanctions'
```

Dans `CarteExplication`, juste après le bloc `{d.statut === 'reponse_recuperee' ? (… Réponse récupérée le …) : null}`, ajouter :

```jsx
        {libelleSanction(d) ? (
          <Info icone="⚖️" styles={styles} couleur={d.sanction === 'aucune' ? '#3B8D2F' : '#7A1E1E'} gras>
            Sanction : {libelleSanction(d)}{d.sanction_par_nom ? ` · par ${d.sanction_par_nom}` : ''}
          </Info>
        ) : null}
        {d.reponse_photo_url ? (
          <TouchableOpacity onPress={() => onVoirReponse(d.reponse_photo_url)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
            <Image source={{ uri: miniature(d.reponse_photo_url, 56) }} style={{ width: 56, height: 56, borderRadius: 8 }} />
            <Text style={[styles.boutonTxt, { color: '#3B8D2F' }]}>🖼️ Photo de la réponse — voir</Text>
          </TouchableOpacity>
        ) : null}
```

- [ ] **Step 2: Bouton « Lettre de sanction » chez le gérant (`app/demandes-explication.js`)**

Imports :

```js
import { lettreSanctionPossible } from '../lib/lettreSanction'
import { genererPdfExplication, genererPdfSanction } from '../lib/pdfDocuments'
```

(remplace l'import existant de `genererPdfExplication`.)

Fonction, à côté de `imprimerPdf` :

```js
  async function imprimerSanction(d) {
    try { await genererPdfSanction({ demande: d, restaurantNom }) } catch (_e) { Alert.alert('Erreur', 'Impossible de générer la lettre') }
  }
```

Dans le rendu de la liste, remplacer le calcul et la condition d'affichage des actions :

```jsx
              const peutPdf = ['acceptee', 'envoyee', 'relancee', 'reponse_recuperee'].includes(d.statut)
              const peutDeposer = !d.reponse_fichier_url && ['envoyee', 'relancee'].includes(d.statut)
              const peutLettre = lettreSanctionPossible(d)
```

et `{peutPdf || peutDeposer ? (` devient `{peutPdf || peutDeposer || peutLettre ? (` ; à l'intérieur de `<View style={styles.actions}>`, juste après le bouton « 📄 Télécharger la demande », ajouter :

```jsx
                    {peutLettre && (
                      <Bouton label="📄 Lettre de sanction" variante="plein" couleur="#7A1E1E" flex styles={styles} onPress={() => imprimerSanction(d)} />
                    )}
```

- [ ] **Step 3: Lint + tests**

Run: `npm run lint 2>&1 | tail -2; for f in lib/*.test.mjs; do node "$f" >/dev/null 2>&1 || echo "ECHEC $f"; done`
Expected: `0 errors`, aucune ligne ECHEC.

- [ ] **Step 4: Commit**

```bash
git add components/demandes/Cartes.js app/demandes-explication.js
git commit -m "feat(explication): sanction et photo sur la carte, lettre de sanction côté gérant"
```

---

### Task 7: Avertissement dans Présences, contrôle final

**Files:**
- Modify: `app/presences.js` (`chargerDonnees`, rendu de la ligne)
- Modify: `handoff.md` (section du chantier)

**Interfaces:**
- Consumes: `miseAPiedDuJour(sanctions, travailleurId, date)`, `fmtJourMois(iso)` (Task 2).

- [ ] **Step 1: Charger les mises à pied du jour (`app/presences.js`)**

Import :

```js
import { fmtJourMois, miseAPiedDuJour } from '../lib/sanctions'
```

État, à côté de `autoStatuts` :

```js
  const [misesAPied, setMisesAPied] = useState([]) // mises à pied en cours à la date du point
```

Dans `chargerDonnees`, ajouter la requête et l'attendre avec les autres :

```js
    const misesQuery = supabase
      .from('demandes_explication')
      .select('travailleur_id, sanction, mise_a_pied_debut, mise_a_pied_fin')
      .eq('restaurant_id', restaurantId)
      .eq('sanction', 'mise_a_pied')
      .lte('mise_a_pied_debut', dateRef)
      .gte('mise_a_pied_fin', dateRef)

    const [{ data: travData }, { data: presData }, { data: demandesData }, { data: misesData }] =
      await Promise.all([travQuery, presQuery, demandesQuery, misesQuery])
    setMisesAPied(misesData || [])
```

(Remplace l'ancienne ligne `const [{ data: travData }, { data: presData }, { data: demandesData }] = await Promise.all([travQuery, presQuery, demandesQuery])`.)

- [ ] **Step 2: Bandeau sur la ligne du travailleur**

Dans `travailleurs.map(t => {`, après `const autoStatut = autoStatuts[t.id]` :

```js
            const miseAPied = miseAPiedDuJour(misesAPied, t.id, dateJour || new Date().toISOString().split('T')[0])
```

Juste après le bloc `{autoStatut && (… autoStatutBanner …)}` :

```jsx
                {miseAPied && (
                  <View style={[styles.autoStatutBanner, { backgroundColor: '#FDECEA' }]}>
                    <Text style={[styles.autoStatutTxt, { color: '#7A1E1E' }]}>
                      🚫 Mise à pied jusqu'au {fmtJourMois(miseAPied.mise_a_pied_fin)} — ce jour ne sera pas payé
                    </Text>
                  </View>
                )}
```

Le pointage reste possible (aucune condition ajoutée sur `onPress` / `disabled`).

- [ ] **Step 3: Contrôle final**

Run:
```bash
for f in lib/*.test.mjs; do node "$f" >/dev/null 2>&1 || echo "ECHEC $f"; done
npm run lint 2>&1 | tail -2
npx expo export -p web --output-dir /private/tmp/claude-501/-Users-macbookpro-samtrackly/c470536b-98e4-4c27-a386-b615efd88ed8/scratchpad/export-web-sanction 2>&1 | tail -2
```
Expected: aucune ligne ECHEC ; `0 errors` ; export web terminé sans erreur (contrôle de compilation, aucun serveur local lancé).

- [ ] **Step 4: Handoff**

Ajouter en tête des chantiers de `handoff.md` :

```markdown
## Sanction à la réponse récupérée (04/12/2026) — branche feat/explication-sanction
- Spéc : docs/superpowers/specs/2026-12-04-explication-sanction-design.md · plan : docs/superpowers/plans/2026-12-04-explication-sanction.md
- « Réponse récupérée » : note + photo facultatives, sanction obligatoire (aucune, avertissement, blâme, mise à pied 1–8 j, licenciement, autre).
- Mise à pied retenue sur la paie (état restaurant + administration, colonne jours_mise_a_pied) ; avertissement dans Présences.
- Lettre de sanction PDF (lib/lettreSanction.js) — le modèle de licenciement est à faire relire par un juriste.
- Migration supabase_explication_sanction.sql À PASSER avant publication. Rien publié.
```

- [ ] **Step 5: Commit + push + graphe**

```bash
git add app/presences.js handoff.md
git commit -m "feat(presences): avertissement de mise à pied ; docs: handoff sanction"
git push
graphify update .
```
