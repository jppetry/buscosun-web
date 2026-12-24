/**
 * publish-repack.mjs — Ablage der Repack-Bilder (Phase BW-2, `audit/bandbreite.md`).
 *
 * Legt den Inhalt von `data/repack/` in das öffentliche Daten-Repo
 * `buscosun-data` und liefert den Commit-SHA zurück, unter dem die Bilder auf
 * jsDelivr unveränderlich abrufbar sind.
 *
 * ── Warum ein eigenes Repo ─────────────────────────────────────────────────
 * 8 Läufe/Tag × 5,35 MiB wären im Hauptrepo dauerhaftes Wachstum, und Git
 * vergisst nichts. `buscosun-web/.git` liegt bereits bei ~488 MB und wird bei
 * JEDEM Netlify-Build geklont.
 *
 * ── Warum EINE Commit-Historie (Force-Push) ────────────────────────────────
 * Der Plan sah „alte Tags aufräumen" als Retention vor. Das räumt nichts auf:
 * ein gelöschtes Tag lässt die Blobs im Repo, ein Tag HÄLT sie sogar am Leben.
 * 8 Läufe/Tag wären ~15,6 GB/Jahr unwiderruflich in der Historie.
 *
 * Deshalb: jeder Publish baut eine FRISCHE Historie aus zwei Commits und
 * force-pusht sie. Das Repo bleibt konstant bei ~21 MiB (Retention `REPACK_KEEP`
 * Läufe); ältere Objekte werden unerreichbar und von GitHub irgendwann geräumt.
 *
 * Der Preis, ehrlich benannt: ein Client, der noch ein Manifest mit einem alten
 * SHA in der Hand hält, bekommt nach der GitHub-Räumung 404 — und fällt auf den
 * GRIB-Pfad zurück (BW-3). Die KORREKTHEIT hängt am Fallback, nicht am
 * Räumzeitpunkt; die Räumverzögerung ist nur Effizienz. Die Daten sind
 * vollständig aus DWD-Rohdaten reproduzierbar, es geht nichts verloren.
 *
 * ── Warum der Push eine Bedingung trägt (V-BW-58, 2026-10-11) ──────────────
 * `main` gehört nicht dem Repack allein: Radar, obs, road, sea, point und precipsum
 * legen im selben Repo ab (2026-10-10: 200 Commits in 172 min, Median 43 s). Der
 * frühere Publish baute den Baum in einem NEU angelegten Repo und pushte einmal mit
 * `--force`. Das hatte zwei Folgen, beide nachgestellt in `verify:repack-publish`:
 *   1. git kannte kein einziges Objekt des Remotes und lud den GANZEN Bestand hoch
 *      (gemessen am echten Baum: 595 MiB statt 14). Bewegte sich `main` in dieser
 *      Zeit, wies GitHub den Push ab — seit dem obs-Dauerlauf (07.10.) in zwei von
 *      drei Läufen; ganze ICON-D2-Läufe fehlten der Karte.
 *   2. Gelang der Push, war alles weg, was andere zwischen Klon und Push abgelegt
 *      hatten.
 * Jetzt entstehen die zwei Commits IM Klon (`commit-tree`, Wurzel ohne Eltern — die
 * Historie wird weiter ersetzt), der Push überträgt nur das Neue und gilt nur, wenn
 * `main` noch der Stand ist, auf dem der Baum steht (`--force-with-lease`). Sonst:
 * neuen Stand holen, Baum darauf neu bauen, wieder versuchen (`REPACK_PUSH_ATTEMPTS`,
 * Default 8). Der abgelegte Baum ist Byte für Byte derselbe wie zuvor.
 *
 * ── Warum zwei Commits ─────────────────────────────────────────────────────
 * `index.json` muss den SHA nennen, unter dem die Bilder liegen — den es vor dem
 * Commit nicht gibt. Also: Commit 1 = Bilder (sein SHA wandert ins Manifest),
 * Commit 2 = `index.json`, das auf Commit 1 zeigt. Beide sind von `main` aus
 * erreichbar, jsDelivr löst jeden davon auf. Kein API-Aufruf, kein Rate-Limit,
 * kein Token.
 *
 * ── Was NICHT hier passiert ────────────────────────────────────────────────
 * Das Umlegen des Manifests. Das tun `warm-{wind,grib}.mjs`, und zwar erst,
 * wenn `index.json` den Lauf führt — dieselbe Reihenfolge „erst ablegen, dann
 * umlegen", die die Warm-Crons schon haben.
 *
 * ENV:
 *   REPACK_OUT    Quelle. Default `data/repack`.
 *   REPACK_REPO   Ziel-Remote. Default https://github.com/jppetry/buscosun-data.git
 *   REPACK_WORK   Arbeitsverzeichnis. Default `.cache/repack-repo`.
 *   REPACK_KEEP   Wie viele Läufe im Repo bleiben. Default 4 (= 12 h).
 *   REPACK_PUSH_ATTEMPTS  Wie oft neu aufgesetzt wird, wenn `main` sich bewegt hat. Default 8.
 *
 *   node scripts/publish-repack.mjs          # Probelauf: baut den Baum, pusht NICHT
 *   node scripts/publish-repack.mjs --push   # legt ab
 */

import { execFileSync } from 'node:child_process';
import {
  mkdirSync, rmSync, existsSync, readFileSync, writeFileSync,
  readdirSync, cpSync, statSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RUNS_DIR, HSURF_FILE, CDN_BASE, indexEntry, EXTRA_FILE, SCHEMA, purgeIndexUntilFresh, RUN_POINTER_FILE, runPointerUrl, warmUrlsFor, warmCdnFiles } from './lib/repackManifest.mjs';

const OUT_DIR = resolve(process.env.REPACK_OUT || 'data/repack');
const REPO = process.env.REPACK_REPO || 'https://github.com/jppetry/buscosun-data.git';
const WORK = resolve(process.env.REPACK_WORK || '.cache/repack-repo');
const KEEP = Number(process.env.REPACK_KEEP ?? 4);
const TEMPLATE = resolve('scripts/repack-repo');
const PUSH = process.argv.includes('--push');

// V-BW-58: wie oft der Publish neu aufsetzt, wenn `main` sich unter ihm bewegt hat.
const ATTEMPTS = Math.max(1, Number(process.env.REPACK_PUSH_ATTEMPTS ?? 8) || 1);

const log = (...a) => console.log('[publish]', ...a);
const git = (args, opts = {}) =>
  execFileSync('git', args, { cwd: WORK, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
/** Die eine Zeile, die sagt, warum git abgelehnt hat — ohne Zugangsdaten aus der Remote-URL. */
const gitReason = (e) => {
  const lines = String(e.stderr || e.message).split('\n').map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /rejected|^fatal:|^error:/.test(l)) ?? lines[0] ?? 'unbekannt';
  return hit.replace(/\/\/[^@/\s]+@/g, '//***@');
};

/** Vorhandene Lauf-Verzeichnisse eines Baums (neueste zuerst). */
export function runsIn(root) {
  const dir = join(root, RUNS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => /^\d{10}$/.test(n)).sort().reverse();
}

/**
 * Retention: die `keep` neuesten Läufe bleiben, der Rest fliegt.
 * Gibt die entfernten Läufe zurück — Weggelassenes wird GENANNT, nicht
 * stillschweigend gekürzt (V-246-Muster).
 */
export function prune(root, keep = KEEP) {
  const all = runsIn(root);
  const drop = all.slice(keep);
  for (const run of drop) rmSync(join(root, RUNS_DIR, run), { recursive: true, force: true });
  return { kept: all.slice(0, keep), dropped: drop };
}

function dirBytes(root) {
  let n = 0;
  const walk = (p) => {
    for (const e of readdirSync(p, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const f = join(p, e.name);
      if (e.isDirectory()) walk(f); else n += statSync(f).size;
    }
  };
  if (existsSync(root)) walk(root);
  return n;
}

async function main() {
  if (!existsSync(join(OUT_DIR, RUNS_DIR))) {
    console.error(`[publish] Keine Producer-Ausgabe in ${OUT_DIR}/${RUNS_DIR} — erst \`npm run repack\`.`);
    process.exit(1);
  }
  const fresh = runsIn(OUT_DIR);
  if (!fresh.length) { console.error('[publish] Keine Läufe gefunden.'); process.exit(1); }
  log(`Lokal produziert: [${fresh.join(', ')}] · Ziel ${REPO} · Retention ${KEEP}`);

  // ── 1. Aktuellen Repo-Stand holen (flach), damit die Retention die ÄLTEREN
  //       Läufe behalten kann, ohne sie neu zu rechnen.
  //
  // ⚠️ DIE gefährlichste Stelle des Skripts. Der Publish ersetzt die Historie
  // per Force-Push — was der Klon nicht mitbringt, ist danach weg. Einen
  // fehlgeschlagenen Klon als „dann eben erster Publish" zu lesen, macht aus
  // einem Netzaussetzer einen DATENVERLUST: das Repo fiele auf den einen frisch
  // gerechneten Lauf zurück, und jeder Client mit einem älteren Manifest liefe
  // still in den GRIB-Fallback.
  //
  // Kein Gedankenspiel — am 2026-08-23 beim zweiten echten Publish passiert:
  //   error: RPC failed; curl 56 Recv failure: Connection was reset
  // Das Skript meldete „erster Publish" und baute einen Baum mit 1 statt 3
  // Läufen; nur weil der Push danach in derselben Störung hängenblieb, ist
  // nichts verloren gegangen.
  //
  // Deshalb wird die Frage „gibt es überhaupt einen Bestand?" GETRENNT und
  // VORHER beantwortet — mit `ls-remote`, das nur die Ref-Liste überträgt und
  // deshalb nicht an derselben Übertragung scheitern kann wie ein Klon.
  let heads = null;
  try {
    heads = execFileSync('git', ['ls-remote', '--heads', REPO],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    console.error(`[publish] \`git ls-remote\` fehlgeschlagen: ${String(e.stderr || e.message).split('\n')[0]}`);
    console.error('[publish] Ob es einen Bestand gibt, ist damit UNBEKANNT — ein Force-Push wäre ein '
      + 'Blindflug. Abbruch ohne Push; der nächste Lauf heilt.');
    return 1;
  }

  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });

  // `base` = der Stand von `main`, auf dem der Baum eines Versuchs steht (null = erster Publish).
  let base = null;
  if (!heads) {
    log('Remote führt keine Zweige → erster Publish.');
    git(['init', '--quiet', '--initial-branch=main']);
    git(['remote', 'add', 'origin', REPO]);
  } else {
    let cloned = false, lastErr = '';
    for (let i = 1; i <= 2 && !cloned; i++) {
      try {
        execFileSync('git', ['clone', '--depth=1', '--quiet', REPO, WORK], { stdio: ['ignore', 'pipe', 'pipe'] });
        cloned = true;
      } catch (e) {
        lastErr = String(e.stderr || e.message).split('\n')[0];
        log(`Klon-Versuch ${i}/2 fehlgeschlagen (${lastErr})`);
        rmSync(WORK, { recursive: true, force: true });
        mkdirSync(WORK, { recursive: true });
      }
    }
    if (!cloned) {
      console.error(`[publish] Bestand ist vorhanden (${heads.split('\n').length} Zweig(e)), aber nicht klonbar: ${lastErr}`);
      console.error('[publish] Abbruch OHNE Push — ein Force-Push würde jetzt die vorhandenen Läufe '
        + 'löschen. Der nächste Lauf heilt.');
      return 1;
    }
    base = git(['rev-parse', 'HEAD']);
    log(`Bestand geklont (${(dirBytes(WORK) / 1048576).toFixed(1)} MiB, Läufe [${runsIn(WORK).join(', ')}])`);
  }
  git(['config', 'user.name', 'buscosun-repack[bot]']);
  git(['config', 'user.email', 'repack@users.noreply.github.com']);

  // ── 2.–6. je Versuch: auf den AKTUELLEN Stand von `main` setzen, den Baum bauen, ablegen.
  //
  // V-BW-58: `main` bewegt sich ständig (Radar, obs, road, sea, point — am 2026-10-10 im Median
  // alle 43 s ein Push). Der Push gelingt deshalb nur, wenn `main` noch genau der Stand ist, auf
  // dem der Baum steht (`--force-with-lease` auf `base`); sonst wird neu aufgesetzt. So geht kein
  // fremder Commit verloren, und ein dazwischengekommener Push kostet einen Versuch statt den Lauf.
  let dataSha = '', headSha = '', index = null, kept = [], pushed = false;
  for (let attempt = 1; attempt <= ATTEMPTS && !pushed; attempt++) {
    if (base !== null) {
      let tip;
      try {
        git(['fetch', '--quiet', '--depth=1', 'origin', 'main']);
        tip = git(['rev-parse', 'FETCH_HEAD']);
      } catch (e) {
        log(`Versuch ${attempt}/${ATTEMPTS}: Stand von main nicht lesbar (${gitReason(e)})`);
        continue;
      }
      if (tip !== base || attempt > 1) {
        // Arbeitsbaum = exakt der neue Stand, wie nach einem frischen Klon (auch die eigenen
        // Auflagen des letzten Versuchs fliegen raus und werden unten neu aufgelegt).
        git(['reset', '--quiet', '--hard', tip]);
        git(['clean', '-fdxq']);
        if (tip !== base) log(`main hat sich bewegt (${base.slice(0, 7)} → ${tip.slice(0, 7)}) — Baum auf den neuen Stand gesetzt`);
        base = tip;
      }
    }

    // ── 2. Frische Läufe drüberlegen + lauf-unabhängige Dateien.
    mkdirSync(join(WORK, RUNS_DIR), { recursive: true });
    for (const run of fresh) {
      cpSync(join(OUT_DIR, RUNS_DIR, run), join(WORK, RUNS_DIR, run), { recursive: true });
    }
    const hsurfSrc = join(OUT_DIR, HSURF_FILE);
    if (existsSync(hsurfSrc)) cpSync(hsurfSrc, join(WORK, HSURF_FILE));

    // ── 3. Retention.
    const pruned = prune(WORK, KEEP);
    kept = pruned.kept;
    if (pruned.dropped.length) log(`Retention: [${pruned.dropped.join(', ')}] entfernt, [${kept.join(', ')}] bleiben.`);

    // ── 4. Begleitdateien (Lizenz/Attribution ist Pflicht, nicht Kür) + der
    //       Producer-Workflow des Daten-Repos. Beide werden in `buscosun-web`
    //       gepflegt (`scripts/repack-repo/`) und hier nur ausgelegt — damit sie
    //       reviewbar bleiben, ohne in `buscosun-web/.github/workflows/` zu
    //       landen (STOPP-&-FRAGEN-Zone).
    if (existsSync(TEMPLATE)) {
      cpSync(join(TEMPLATE, 'README.md'), join(WORK, 'README.md'));
      const wfPath = join(WORK, '.github', 'workflows', 'build.yml');
      // ⚠️ Der `GITHUB_TOKEN` einer Action darf Workflow-Dateien NICHT anlegen
      // oder ändern („refusing to allow a GitHub App to create or update workflow
      // file … without `workflows` permission"). Ein Publish aus der Action, der
      // `build.yml` verändert, wird also ABGEWIESEN — und zwar der ganze Push,
      // samt aller Bilder. Deshalb: in der Action wird die Datei nie verändert,
      // sondern die aus dem Klon behalten; die Abweichung wird laut gemeldet,
      // damit der Mensch sie selbst pusht (ein Nutzer-Token darf es).
      const seeded = existsSync(wfPath) ? readFileSync(wfPath) : null;
      mkdirSync(join(WORK, '.github', 'workflows'), { recursive: true });
      cpSync(join(TEMPLATE, 'workflow-build.yml'), wfPath);
      if (process.env.GITHUB_ACTIONS === 'true' && seeded && !seeded.equals(readFileSync(wfPath))) {
        writeFileSync(wfPath, seeded);
        log('⚠ workflow-build.yml weicht vom abgelegten Stand ab. In der Action kann sie nicht '
          + 'gepusht werden (Token darf keine Workflow-Dateien ändern) → alter Stand behalten. '
          + 'Bitte von Hand nach buscosun-data pushen.');
      }
      if (process.env.GITHUB_ACTIONS === 'true' && !seeded) {
        // Erstlauf aus der Action: die Datei anzulegen würde den Push abweisen.
        rmSync(join(WORK, '.github'), { recursive: true, force: true });
        log('⚠ Kein Workflow im Bestand — in der Action wird keiner angelegt (Token-Grenze). '
          + 'Erstablage bitte lokal mit `npm run repack:publish -- --push`.');
      }
    }

    // ── 5. Commit 1: die Bilder. Sein SHA ist der, den das Manifest nennt.
    // Frische Historie: der Bestand wird als NEUER Wurzel-Commit abgelegt, nicht
    // an den geklonten angehängt. Sonst wüchse die Historie um 5,35 MiB je Lauf,
    // für immer — genau das, was die Tag-Retention des Plans NICHT verhindert.
    // Der Wurzel-Commit entsteht IM Klon (`commit-tree` ohne Eltern) statt in einem
    // neu angelegten Repo: so kennt git die Objekte, die das Remote schon hat, und
    // der Push überträgt nur den neuen Lauf statt des ganzen Baums (V-BW-58).
    git(['add', '-A']);
    dataSha = git(['commit-tree', git(['write-tree']), '-m', `data: ICON-D2 repack ${kept[0]} (${kept.length} Läufe)`]);

    // ── 6. Commit 2: der Index, der auf Commit 1 zeigt.
    index = {
      schema: SCHEMA,
      commit: dataSha,
      base: CDN_BASE,
      hsurf: existsSync(join(WORK, HSURF_FILE)) ? HSURF_FILE : null,
      publishedAt: new Date().toISOString(),
      source: 'Deutscher Wetterdienst, ICON-D2 (opendata.dwd.de), CC BY 4.0',
      producer: 'buscosun-web/scripts/repack-icon-d2.mjs',
      keep: KEEP,
      runs: kept.map((run) => {
        const read = (f) => JSON.parse(readFileSync(join(WORK, RUNS_DIR, run, f), 'utf8'));
        return indexEntry(read('repack.json'), existsSync(join(WORK, RUNS_DIR, run, EXTRA_FILE)) ? read(EXTRA_FILE) : null);
      }),
    };
    writeFileSync(join(WORK, 'index.json'), JSON.stringify(index, null, 2) + '\n');
    // BW-9: je Lauf ein ZEIGER `runs/<run>/index.json` = Commit + der Index-Eintrag
    // dieses Laufs. Für einen neuen Lauf ist das ein Pfad, den jsDelivr nie gesehen
    // hat — und den holt es frisch (§28.4), während `@main/index.json` am Origin
    // Minuten alt sein kann (§28.9). Der Client kennt den Lauf aus dem Manifest
    // und damit den Pfad. Für ältere Läufe ändert sich der Zeiger mit jedem
    // Force-Push (neuer Daten-SHA) — ein gecachter alter Zeiger nennt dann einen
    // älteren Commit, dessen Objekte bis zur Räumung liegen (BW-2-Regel: 404 ⇒ GRIB).
    for (const entry of index.runs) {
      writeFileSync(join(WORK, RUNS_DIR, entry.run, RUN_POINTER_FILE),
        JSON.stringify({ schema: SCHEMA, commit: dataSha, base: CDN_BASE, publishedAt: index.publishedAt, runs: [entry] }, null, 2) + '\n');
    }
    git(['add', '-A']);
    headSha = git(['commit-tree', git(['write-tree']), '-p', dataSha, '-m', `index: ${kept[0]} → ${dataSha.slice(0, 7)}`]);

    const bytes = dirBytes(WORK);
    log(`Baum fertig: ${kept.length} Läufe, ${(bytes / 1048576).toFixed(2)} MiB`);
    log(`  Daten-Commit ${dataSha}  ← dieser SHA steht im Manifest`);
    log(`  Index-Commit ${headSha}`);

    if (!PUSH) {
      log('PROBELAUF — nicht gepusht. Mit `--push` ablegen.');
      log(`Prüfen: ${CDN_BASE}@${dataSha}/${RUNS_DIR}/${kept[0]}/wind-000.png`);
      return 0;
    }

    // Die Historie wird bei jedem Publish ersetzt (s. Kopfkommentar) — aber nur, wenn `main`
    // noch der Stand ist, auf dem dieser Baum steht. Leerer Erwartungswert = „gibt es noch nicht".
    try {
      git(['push', '--quiet', `--force-with-lease=refs/heads/main:${base ?? ''}`, 'origin', `${headSha}:refs/heads/main`]);
      pushed = true;
      log(`Abgelegt → ${REPO} (main = ${headSha.slice(0, 7)}, Versuch ${attempt}/${ATTEMPTS})`);
    } catch (e) {
      log(`Versuch ${attempt}/${ATTEMPTS} abgelehnt (${gitReason(e)})${base !== null && attempt < ATTEMPTS ? ' — neu aufsetzen auf den aktuellen Stand' : ''}`);
      if (base === null) break;   // erster Publish: kein Bestand, auf den neu aufgesetzt werden könnte
    }
  }
  if (!pushed) {
    console.error(`[publish] Nicht abgelegt nach ${ATTEMPTS} Versuch(en) — im Remote ist nichts ersetzt. Der nächste Lauf heilt.`);
    return 1;
  }

  // ── 7. BW-9: den CDN-Index frisch machen, damit der Browser den Lauf JETZT
  //    sieht — nicht erst nach Warm-Cron-Slot und Netlify-Build (§28.4/§28.5 S1).
  //    `REPACK_NO_PURGE=1` lässt es aus (Tests gegen ein fremdes Remote).
  let cdn = { fresh: false, attempts: 0, note: 'Purge übersprungen (REPACK_NO_PURGE=1)' };
  if (process.env.REPACK_NO_PURGE !== '1') {
    // Zuerst der Zeiger des jüngsten Laufs (neuer Pfad ⇒ frisch), dann der Index.
    // Gemessen (§28.9): ein neuer Pfad erscheint 1–4 min nach dem Push (jsDelivr
    // hält ein 404 am Origin eine Weile fest, wenn der Pfad vorher gefragt wurde);
    // deshalb bis zu 4 Versuche im Abstand von 45 s — das Warten kostet nur
    // Runner-Zeit, nicht Sichtbarkeit (der Push ist längst durch). Der Index wird
    // einmal gepurgt und nur noch protokolliert: am Origin ist er ≥ 48 min alt
    // (gemessen), eine Nachprüfung dort wäre Zeremonie.
    const ptr = await purgeIndexUntilFresh({ commit: dataSha, url: runPointerUrl(kept[0]), attempts: 4, waitMs: 45_000, log: (m) => log(`  CDN Zeiger ${kept[0]}: ${m}`) });
    cdn = await purgeIndexUntilFresh({ commit: dataSha, firstWaitMs: 0, attempts: 1, log: (m) => log(`  CDN Index: ${m}`) });
    cdn = { ...cdn, pointer: ptr };
    log(ptr.fresh ? `CDN-Zeiger ${kept[0]} frisch nach ${ptr.attempts} Versuch(en)` : `⚠ CDN-Zeiger NICHT frisch — ${ptr.note}`);
    log(cdn.fresh ? `CDN-Index frisch nach ${cdn.attempts} Purge(s)` : `⚠ CDN-Index NICHT frisch (Origin-Cache, §28.9) — ${cdn.note}`);

    // ── 8. LZ1/M1 (audit/layer-ladezeit.md §4.3, V-LZ-1): den CDN-Origin wärmen.
    //    Gemessen: der erste Abruf einer Datei kostet am Edge p50 0,60 s / p90
    //    1,43 s TTFB (jsDelivr holt sie erst vom Origin); ist der Origin warm,
    //    sind es p50 0,17 s — für JEDEN Edge weltweit. Die Seite hat zu wenig
    //    Verkehr, um das selbst zu tun (2,75 h nach dem Publish waren die Jetzt-
    //    Schritte von fünf Familien noch kalt). Deshalb fasst der Publisher jede
    //    Datei des jüngsten Laufs einmal an — mit Browser-`Accept-Encoding`
    //    (jsDelivr hält je Variante einen Eintrag, V-LZ-10), in beiden URL-Formen
    //    (`@main` seit LZ1, `@<commit>` für alte Bundles). ≈ 26 MB je Publish von
    //    jsDelivr, 0 von Netlify. Nie fatal. `REPACK_NO_WARM=1` lässt es aus.
    //    `@main` nur, wenn der Zeiger unter `@main` frisch ist — sonst könnte ein
    //    404 für den neuen Lauf am Origin festhängen (§28.9); die gepinnte Form
    //    ist immer sicher.
    if (process.env.REPACK_NO_WARM !== '1') {
      const all = warmUrlsFor(index, { pinned: true });
      const urls = ptr.fresh ? all : all.filter((u) => !u.includes('@main/') || u.endsWith('/index.json'));
      const stat = await warmCdnFiles(urls, { concurrency: 8, log });
      cdn = { ...cdn, warm: stat };
      log(`CDN-Warm-up: ${stat.ok}/${stat.total} ok (${stat.hit} HIT, ${stat.miss} MISS, ${stat.notFound} 404, ${stat.failed} Fehler), ${(stat.bytes / 1048576).toFixed(1)} MiB in ${(stat.ms / 1000).toFixed(0)} s${ptr.fresh ? '' : ' — @main ausgelassen (Zeiger nicht frisch)'}`);
    }
  }

  writeFileSync(join(OUT_DIR, 'published.json'),
    JSON.stringify({ commit: dataSha, head: headSha, base: CDN_BASE, runs: kept, publishedAt: index.publishedAt, cdn }, null, 2) + '\n');
  log(`Notiert → ${join(OUT_DIR, 'published.json')}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((c) => process.exit(c)).catch((e) => { console.error('[publish] FEHLER:', e.message); process.exit(1); });
}
