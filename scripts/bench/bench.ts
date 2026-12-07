// Banc d'essai des modèles de langage de l'application ontoÉthique : lance chaque modèle sur les mêmes entrées
// (runModel.ts, un processus par modèle), compare aux références (passe Albert, notes humaines de l'exemple de l'article)
// et écrit scripts/bench/results/<date>/ : bench.csv, rapport.md, ada_aveugle.md (+ ada_cle.json à ouvrir après).
// Usage : tsx scripts/bench/bench.ts --models "albert:openai/gpt-oss-120b,ollama:gpt-oss:120b" [--zotero <collection> [--group <groupe>]] [--max 10]
//         [--stages existences,pulsations,ada] [--force <modèle>] ; la passe de référence est le premier modèle Albert de la liste
import { execFileSync, spawnSync } from "child_process";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { articleDocuments, CACHE_DIR, zoteroDocuments } from "./inputs";

export const PROVIDERS: Record<string, string> = {
  albert: "https://albert.api.etalab.gouv.fr/v1",
  ollama: "http://127.0.0.1:11434/v1",
  lmstudio: "http://127.0.0.1:1234/v1",
  mlx: "http://127.0.0.1:8080/v1",
};

const arg = (name: string, fallback = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] ?? fallback : fallback; };
export const RESULTS = path.resolve(__dirname, "results");
export const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export interface Spec { label: string; providerName: string; provider: string; model: string; file: string }

export function parseSpecs(list: string, corpus: string): Spec[] {
  return list.split(",").map(s => s.trim()).filter(Boolean).map(s => {
    const i = s.indexOf(":");
    const providerName = s.slice(0, i), model = s.slice(i + 1);
    const provider = PROVIDERS[providerName] ?? providerName;
    if (i < 0 || !/^https?:\/\//.test(provider)) throw new Error(`modèle « ${s} » : attendu <fournisseur>:<modèle>, fournisseur parmi ${Object.keys(PROVIDERS).join(", ")}`);
    const label = `${providerName}:${model}`;
    return { label, providerName, provider, model, file: path.join(RESULTS, "raw", corpus, `${slugify(label)}.json`) };
  });
}

// état du modèle chargé par Ollama (moteur, mémoire, contexte), lu juste après sa passe
export function ollamaPs(model: string): string | undefined {
  try {
    const out = execFileSync("ollama", ["ps"], { encoding: "utf-8" });
    const lines = out.trim().split("\n");
    return [lines[0], ...lines.filter(l => l.startsWith(model + " ") || l.startsWith(model + "\t"))].join("\n");
  } catch { return undefined; }
}

// ==========================================
// Mesures
// ==========================================
const STOP = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "et", "a", "au", "aux", "un", "une", "en", "par", "pour", "sur"]);
const tokens = (s: string) => new Set(slugify(s).split("-").filter(t => t.length > 1 && !STOP.has(t)));
function jaccard(a: Set<string>, b: Set<string>) { let n = 0; for (const t of a) if (b.has(t)) n++; return n / (a.size + b.size - n || 1); }

// recouvrement de deux listes d'existences (nom + identifiant + description), appariement glouton, F1
export function overlap(found: any[], ref: any[], threshold = 0.2) {
  if (!found.length || !ref.length) return null;
  const fa = found.map(e => tokens(`${e.name} ${e.id} ${e.description ?? ""}`)), ra = ref.map(e => tokens(`${e.name} ${e.id} ${e.description ?? ""}`));
  const pairs: [number, number, number][] = [];
  fa.forEach((f, i) => ra.forEach((r, j) => pairs.push([jaccard(f, r), i, j])));
  pairs.sort((x, y) => y[0] - x[0]);
  const ui = new Set<number>(), uj = new Set<number>();
  let matched = 0;
  for (const [s, i, j] of pairs) if (s >= threshold && !ui.has(i) && !uj.has(j)) { ui.add(i); uj.add(j); matched++; }
  const p = matched / found.length, r = matched / ref.length;
  return p + r ? (2 * p * r) / (p + r) : 0;
}

// notes par (document, existence, pouvoir ou valeur), moyennées quand plusieurs pulsations concernent la même existence
export function scores(run: any, existences: any[]): Map<string, number> {
  const ids = new Set(existences.map((e: any) => e.id));
  const resolve = (ref: string) => (ids.has(ref) ? ref : existences.find((e: any) => slugify(e.name) === slugify(ref) || slugify(e.id) === slugify(ref))?.id ?? null);
  const acc = new Map<string, number[]>();
  for (const d of run?.stages?.pulsations?.documents ?? []) for (const p of d.pulsations ?? []) {
    const ex = resolve(String(p.existence ?? ""));
    if (!ex) continue;
    for (const [k, v] of Object.entries(p)) {
      const score = typeof v === "number" ? v : (v as any)?.score;
      if (typeof score !== "number" || ["moment", "existence"].includes(k)) continue;
      const key = `${d.key}|${ex}|${k}`;
      acc.set(key, [...(acc.get(key) ?? []), Math.max(-100, Math.min(100, score))]);
    }
  }
  return new Map([...acc].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
}

// écart absolu moyen et accord de signe (zone neutre de ±10) sur les clés communes ; couverture : part des clés de référence notées
export function compare(found: Map<string, number>, ref: Map<string, number>) {
  const keys = [...ref.keys()].filter(k => found.has(k));
  if (!keys.length) return null;
  const sign = (x: number) => (x > 10 ? 1 : x < -10 ? -1 : 0);
  const mae = keys.reduce((n, k) => n + Math.abs(found.get(k)! - ref.get(k)!), 0) / keys.length;
  const agree = keys.filter(k => sign(found.get(k)!) === sign(ref.get(k)!)).length / keys.length;
  return { mae, agree, coverage: keys.length / ref.size };
}

export function calls(run: any) {
  const list = [run?.stages?.existences?.call, ...(run?.stages?.pulsations?.documents ?? []).map((d: any) => d.call), run?.stages?.ada?.call].filter(Boolean);
  const ok = list.filter((c: any) => c.ok);
  const out = ok.reduce((n: number, c: any) => n + c.outputTokens, 0), ms = ok.reduce((n: number, c: any) => n + c.latencyMs, 0);
  return { total: list.length, ok: ok.length, schemaOk: list.filter((c: any) => c.schemaOk).length, schemaTotal: list.filter((c: any) => c.schemaOk !== undefined).length, latencyS: ms / 1000, outputTokens: out, tokS: ms ? out / (ms / 1000) : 0 };
}

const f = (x: number | null | undefined, d = 0) => (x === null || x === undefined || Number.isNaN(x) ? "—" : x.toFixed(d));

// mélange déterministe (graine = date) pour l'évaluation à l'aveugle
function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs]; let s = seed;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

async function main() {
  // connexions de l'application (Zotero) : .env.ontoethique surcharge .env
  for (const f of [".env", ".env.ontoethique"]) {
    const file = path.resolve(__dirname, "../..", f);
    if (fs.existsSync(file)) Object.assign(process.env, dotenv.parse(fs.readFileSync(file)));
  }
  const zotero = arg("zotero");
  const corpus = zotero ? `zotero-${slugify(zotero)}` : "article";
  const specs = parseSpecs(arg("models", "albert:openai/gpt-oss-120b"), corpus);
  const force = new Set(arg("force").split(",").filter(Boolean));
  const stages = arg("stages", "existences,pulsations,ada").split(",");

  // entrées communes, mises en cache
  const { articleExample } = await import("../../src/lib/ontoethique/example");
  const { ontoEthiqueConfig: config } = await import("../../src/config/ontoethique");
  const example = articleExample("bench", config);
  const documents = zotero ? await zoteroDocuments(zotero, Number(arg("max", "10")), arg("group") || undefined) : articleDocuments();
  if (!documents.length) throw new Error("aucun document lisible dans la collection");
  // activité : celle de l'exemple pour l'article ; pour une collection, l'activité de la configuration de l'application
  const activity = zotero ? config.activity : example.activity;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const inputFile = (name: string, existences: any[] | null) => {
    const file = path.join(CACHE_DIR, `entrees-${corpus}-${name}.json`);
    fs.writeFileSync(file, JSON.stringify({ corpus, stages, activity, existences, documents }, null, 2));
    return file;
  };
  // existences fixées pour l'évaluation des affects : celles de l'exemple (article), sinon celles de la passe de référence
  // Albert, qui passe donc en premier
  const refSpec = specs.find(s => s.providerName === "albert");
  const ordered = refSpec ? [refSpec, ...specs.filter(s => s !== refSpec)] : specs;
  const fixedExistences = (): any[] | null => {
    if (!zotero) return example.existences;
    if (!refSpec || !fs.existsSync(refSpec.file)) return null;
    return JSON.parse(fs.readFileSync(refSpec.file, "utf-8")).stages?.pulsations?.existences ?? null;
  };

  // passes des modèles (une passe déjà faite est réutilisée : la référence Albert n'est appelée qu'une fois)
  for (const s of ordered) {
    if (fs.existsSync(s.file) && !force.has(s.label) && !force.has(s.model)) { console.log(`♻️  ${s.label} : passe existante réutilisée`); continue; }
    const existences = s === refSpec ? (zotero ? null : example.existences) : fixedExistences();
    if (zotero && s !== refSpec && !existences) { console.warn(`⚠️ ${s.label} : pas de passe de référence Albert pour fixer les existences, passe ignorée`); continue; }
    fs.mkdirSync(path.dirname(s.file), { recursive: true });
    console.log(`🚀 ${s.label}`);
    const r = spawnSync(process.execPath, [require.resolve("tsx/cli"), path.join(__dirname, "runModel.ts"), inputFile(slugify(s.label), existences), s.file, s.provider, s.model], { stdio: "inherit" });
    if (r.status !== 0) { console.warn(`⚠️ ${s.label} : la passe a échoué`); continue; }
    if (s.providerName === "ollama") {
      const run = JSON.parse(fs.readFileSync(s.file, "utf-8"));
      run.ollamaPs = ollamaPs(s.model);
      fs.writeFileSync(s.file, JSON.stringify(run, null, 2));
    }
  }
  const scored = fixedExistences() ?? [];

  const runs = specs.filter(s => fs.existsSync(s.file)).map(s => ({ spec: s, run: JSON.parse(fs.readFileSync(s.file, "utf-8")) }));
  const ref = runs.find(r => r.spec.providerName === "albert");
  const human = new Map<string, number>();
  if (corpus === "article") {
    // notes humaines de l'exemple : chaque pulsation correspond à une trace rédigée dans inputs.ts
    const docOf: Record<string, string> = { "humain-a": "BENCH-A", "humain-b": "BENCH-B1", "ia-b": "BENCH-B2" };
    for (const p of example.pulsations) {
      for (const [k, e] of Object.entries(p.evaluations)) if (typeof e.score === "number") human.set(`${docOf[p.existence]}|${p.existence}|${k}`, e.score);
      for (const [k, v] of Object.entries(p.values ?? {})) if (typeof v === "number") human.set(`${docOf[p.existence]}|${p.existence}|${k}`, v);
    }
  }
  const refScores = ref ? scores(ref.run, scored) : new Map();
  const refExistences = ref?.run?.stages?.existences?.existences ?? [];

  const rows = runs.map(({ spec, run }) => {
    const c = calls(run);
    const sc = scores(run, scored);
    const ex = run.stages?.existences?.existences ?? [];
    return {
      spec, run, c,
      existences: ex.length,
      overlapRef: ref && ref.spec !== spec ? overlap(ex, refExistences) : null,
      overlapHuman: corpus === "article" ? overlap(ex, example.existences) : null,
      vsRef: ref && ref.spec !== spec ? compare(sc, refScores) : null,
      vsHuman: human.size ? compare(sc, human) : null,
      adaChars: (run.stages?.ada?.text ?? "").length,
    };
  });

  // sorties
  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(RESULTS, date);
  fs.mkdirSync(dir, { recursive: true });
  const header = ["fournisseur", "modele", "corpus", "appels_ok", "appels", "schema_ok", "schema_total", "existences", "recouvrement_existences_ref", "recouvrement_existences_humain",
    "ecart_moyen_ref", "accord_signe_ref", "couverture_ref", "ecart_moyen_humain", "accord_signe_humain", "couverture_humain", "duree_s", "tokens_sortie", "tokens_par_s", "ada_caracteres"];
  const csv = [header.join(";"), ...rows.map(r => [r.spec.providerName, r.spec.model, corpus, r.c.ok, r.c.total, r.c.schemaOk, r.c.schemaTotal, r.existences, f(r.overlapRef, 2), f(r.overlapHuman, 2),
    f(r.vsRef?.mae, 1), f(r.vsRef?.agree, 2), f(r.vsRef?.coverage, 2), f(r.vsHuman?.mae, 1), f(r.vsHuman?.agree, 2), f(r.vsHuman?.coverage, 2), f(r.c.latencyS, 1), r.c.outputTokens, f(r.c.tokS, 1), r.adaChars].join(";"))];
  fs.writeFileSync(path.join(dir, `bench-${corpus}.csv`), csv.join("\n") + "\n");

  // synthèses de l'ADA anonymisées, ordre mélangé ; la correspondance est dans un fichier à part
  const withAda = shuffle(rows.filter(r => r.run.stages?.ada?.text), Number(date.replace(/-/g, "")));
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  fs.writeFileSync(path.join(dir, `ada_aveugle-${corpus}.md`), [
    `# Synthèses de l'ADA — évaluation à l'aveugle (${corpus}, ${date})`, "",
    "Même entrée pour toutes : le modèle de l'exemple de l'article (scénarios A et B) et ses indicateurs. Noter chaque synthèse (justesse, profondeur, fidélité au cadre onto-éthique, qualité du français) avant d'ouvrir `ada_cle-" + corpus + ".json`.", "",
    ...withAda.flatMap((r, i) => [`## Synthèse ${letters[i]}`, "", r.run.stages.ada.text.trim(), "", "Note /10 : …", "", "---", ""]),
  ].join("\n"));
  fs.writeFileSync(path.join(dir, `ada_cle-${corpus}.json`), JSON.stringify(Object.fromEntries(withAda.map((r, i) => [letters[i], r.spec.label])), null, 2) + "\n");

  const md = [
    `# Banc d'essai des modèles — ontoÉthique (${corpus}, ${date})`, "",
    `Entrées : ${documents.length} document(s) ${corpus === "article" ? "rédigés à partir de l'exemple de l'article (scripts/bench/inputs.ts)" : `de la collection Zotero ${zotero}`}, existences fixées pour l'évaluation des affects (${zotero ? "celles de la passe de référence Albert" : "celles de l'exemple"}), synthèse de l'ADA sur le modèle de l'exemple.`,
    `Référence : ${ref ? ref.spec.label : "aucune passe Albert"}${human.size ? " ; notes humaines de l'exemple de l'article" : ""}.`, "",
    "| Modèle | Appels OK | Schéma OK | Existences | Recouvr. réf. | Recouvr. humain | Écart moy. réf. | Accord signe réf. | Écart moy. humain | Accord signe humain | Durée (s) | Tokens/s |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map(r => `| ${r.spec.label} | ${r.c.ok}/${r.c.total} | ${r.c.schemaOk}/${r.c.schemaTotal} | ${r.existences} | ${f(r.overlapRef, 2)} | ${f(r.overlapHuman, 2)} | ${f(r.vsRef?.mae, 1)} | ${f(r.vsRef?.agree, 2)} | ${f(r.vsHuman?.mae, 1)} | ${f(r.vsHuman?.agree, 2)} | ${f(r.c.latencyS, 0)} | ${f(r.c.tokS, 1)} |`),
    "",
    "- Recouvrement : F1 de l'appariement des existences (mots du nom, de l'identifiant et de la description, seuil de Jaccard 0,2) ; indicatif, voir les listes ci-dessous.",
    "- Écart moyen : écart absolu moyen des notes (-100..100) des quatre pouvoirs et des trois valeurs, par document et par existence ; accord de signe avec une zone neutre de ±10.",
    "- Tokens/s : tokens de sortie (raisonnement compris) divisés par la durée totale des appels, traitement du prompt inclus.", "",
    "## Existences identifiées", "",
    ...rows.flatMap(r => [`**${r.spec.label}** : ${(r.run.stages?.existences?.existences ?? []).map((e: any) => `${e.name} (${e.kind})`).join(" ; ") || "—"}`, ""]),
    "## Erreurs", "",
    ...rows.flatMap(r => {
      const errs = [["existences", r.run.stages?.existences?.call], ...(r.run.stages?.pulsations?.documents ?? []).map((d: any) => [`pulsations ${d.key}`, d.call]), ["ada", r.run.stages?.ada?.call]]
        .filter(([, c]) => c && (!c.ok || c.schemaOk === false)).map(([n, c]: any) => `- ${r.spec.label} — ${n} : ${c.ok ? "réponse non conforme au schéma" : c.error}`);
      return errs;
    }),
    ...(rows.some(r => r.c.ok < r.c.total || r.c.schemaOk < r.c.schemaTotal) ? [] : ["Aucune."]),
    "", "## Moteur Ollama", "",
    ...rows.filter(r => r.run.ollamaPs).flatMap(r => ["```", r.run.ollamaPs, "```", ""]),
    `Synthèses de l'ADA à évaluer à l'aveugle : ada_aveugle-${corpus}.md (correspondance dans ada_cle-${corpus}.json).`,
  ];
  fs.writeFileSync(path.join(dir, `rapport-${corpus}.md`), md.join("\n") + "\n");
  console.log(`✅ Résultats : ${dir}`);
}

if (require.main === module) main().catch(e => { console.error("❌", (e as Error).message); process.exit(1); });
