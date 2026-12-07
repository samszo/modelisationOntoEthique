// Tirages répétés du banc à température fixée (existences et affects) : moyenne et dispersion par modèle.
// Les existences évaluées sont celles de la passe de référence Albert (sans température) pour une collection,
// celles de l'exemple pour l'article ; la référence des notes est la moyenne des tirages Albert.
// Usage : tsx scripts/bench/tirages.ts --models "albert:openai/gpt-oss-120b,ollama:gpt-oss:120b" [--zotero <collection> --group <groupe>]
//         [--temperature 0.2] [--runs 3]
import { execFileSync, spawnSync } from "child_process";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { calls, compare, overlap, parseSpecs, RESULTS, scores, slugify, type Spec } from "./bench";
import { articleDocuments, CACHE_DIR, zoteroDocuments } from "./inputs";

const arg = (name: string, fallback = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] ?? fallback : fallback; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const sd = (xs: number[]) => { if (xs.length < 2) return NaN; const m = mean(xs); return Math.sqrt(xs.reduce((n, x) => n + (x - m) ** 2, 0) / (xs.length - 1)); };
const ms = (xs: (number | null | undefined)[], d = 1) => {
  const v = xs.filter((x): x is number => typeof x === "number" && !Number.isNaN(x));
  if (!v.length) return "—";
  return v.length > 1 ? `${mean(v).toFixed(d)} ± ${sd(v).toFixed(d)}` : mean(v).toFixed(d);
};

function ollamaPs(model: string): string | undefined {
  try {
    const lines = execFileSync("ollama", ["ps"], { encoding: "utf-8" }).trim().split("\n");
    return [lines[0], ...lines.filter(l => l.startsWith(model + " "))].join("\n");
  } catch { return undefined; }
}

async function main() {
  for (const f of [".env", ".env.ontoethique"]) {
    const file = path.resolve(__dirname, "../..", f);
    if (fs.existsSync(file)) Object.assign(process.env, dotenv.parse(fs.readFileSync(file)));
  }
  const zotero = arg("zotero");
  const corpus = zotero ? `zotero-${slugify(zotero)}` : "article";
  const temperature = arg("temperature", "0.2");
  const runs = Number(arg("runs", "3"));
  const specs = parseSpecs(arg("models", "albert:openai/gpt-oss-120b"), corpus);

  const { articleExample } = await import("../../src/lib/ontoethique/example");
  const { ontoEthiqueConfig: config } = await import("../../src/config/ontoethique");
  const example = articleExample("bench", config);
  const documents = zotero ? await zoteroDocuments(zotero, Number(arg("max", "10")), arg("group") || undefined) : articleDocuments();
  // existences fixées : celles de la passe de référence Albert déjà faite par bench.ts (collection), sinon celles de l'exemple
  const refFile = path.join(RESULTS, "raw", corpus, "albert-openai-gpt-oss-120b.json");
  const existences = zotero ? JSON.parse(fs.readFileSync(refFile, "utf-8")).stages?.pulsations?.existences : example.existences;
  if (!existences?.length) throw new Error(`existences de référence introuvables (${refFile}) : lancer d'abord bench.ts avec Albert`);
  const activity = zotero ? config.activity : example.activity;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const inputFile = path.join(CACHE_DIR, `entrees-${corpus}-tirages.json`);
  fs.writeFileSync(inputFile, JSON.stringify({ corpus, stages: ["existences", "pulsations"], activity, existences, documents }, null, 2));

  const dirRaw = path.join(RESULTS, "raw", `${corpus}-t${temperature}`);
  fs.mkdirSync(dirRaw, { recursive: true });
  const fileOf = (s: Spec, i: number) => path.join(dirRaw, `${slugify(s.label)}-r${i}.json`);
  const ps: Record<string, string | undefined> = {};
  for (const s of specs) {
    for (let i = 1; i <= runs; i++) {
      const file = fileOf(s, i);
      if (fs.existsSync(file)) { console.log(`♻️  ${s.label} tirage ${i} : réutilisé`); continue; }
      console.log(`🚀 ${s.label} — tirage ${i}/${runs} (température ${temperature})`);
      const r = spawnSync(process.execPath, [require.resolve("tsx/cli"), path.join(__dirname, "runModel.ts"), inputFile, file, s.provider, s.model, temperature], { stdio: "inherit" });
      if (r.status !== 0) console.warn(`⚠️ ${s.label} tirage ${i} : échec`);
    }
    if (s.providerName === "ollama") {
      ps[s.label] = ollamaPs(s.model);
      try { execFileSync("ollama", ["stop", s.model]); } catch { /* déjà déchargé */ }
    }
  }

  // référence : moyenne des notes des tirages Albert
  const drawsOf = (s: Spec) => Array.from({ length: runs }, (_, i) => fileOf(s, i + 1)).filter(f => fs.existsSync(f)).map(f => JSON.parse(fs.readFileSync(f, "utf-8")));
  const avg = (maps: Map<string, number>[]) => {
    const acc = new Map<string, number[]>();
    for (const m of maps) for (const [k, v] of m) acc.set(k, [...(acc.get(k) ?? []), v]);
    return new Map([...acc].map(([k, v]) => [k, mean(v)]));
  };
  const refSpec = specs.find(s => s.providerName === "albert");
  const refDraws = refSpec ? drawsOf(refSpec) : [];
  const refScoresOf = (exclude?: any) => avg(refDraws.filter(d => d !== exclude).map(d => scores(d, existences)));
  const human = new Map<string, number>();
  if (!zotero) {
    const docOf: Record<string, string> = { "humain-a": "BENCH-A", "humain-b": "BENCH-B1", "ia-b": "BENCH-B2" };
    for (const p of example.pulsations) {
      for (const [k, e] of Object.entries(p.evaluations)) if (typeof e.score === "number") human.set(`${docOf[p.existence]}|${p.existence}|${k}`, e.score);
      for (const [k, v] of Object.entries(p.values ?? {})) if (typeof v === "number") human.set(`${docOf[p.existence]}|${p.existence}|${k}`, v);
    }
  }

  const rows = specs.map(s => {
    const draws = drawsOf(s);
    const per = draws.map(d => {
      const ex = d.stages?.existences?.existences ?? [];
      // pour Albert : comparaison de chaque tirage à la moyenne des autres (cohérence propre du modèle)
      const ref = s === refSpec ? refScoresOf(d) : refScoresOf();
      const vsRef = refDraws.length ? compare(scores(d, existences), ref) : null;
      const vsHuman = human.size ? compare(scores(d, existences), human) : null;
      const ov = refDraws.filter(r => r !== d).map(r => overlap(ex, r.stages?.existences?.existences ?? [])).filter((x): x is number => x !== null);
      return { nEx: ex.length, overlapRef: ov.length ? mean(ov) : null, vsRef, vsHuman, c: calls(d) };
    });
    return { s, draws: draws.length, per };
  });

  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(RESULTS, date);
  fs.mkdirSync(dir, { recursive: true });
  const csv = ["fournisseur;modele;corpus;temperature;tirage;existences;recouvrement_existences_ref;ecart_moyen_ref;accord_signe_ref;ecart_moyen_humain;accord_signe_humain;appels_ok;appels;schema_ok;schema_total;duree_s;tokens_par_s",
    ...rows.flatMap(r => r.per.map((p, i) => [r.s.providerName, r.s.model, corpus, temperature, i + 1, p.nEx, p.overlapRef?.toFixed(2) ?? "", p.vsRef?.mae.toFixed(1) ?? "", p.vsRef?.agree.toFixed(2) ?? "",
      p.vsHuman?.mae.toFixed(1) ?? "", p.vsHuman?.agree.toFixed(2) ?? "", p.c.ok, p.c.total, p.c.schemaOk, p.c.schemaTotal, p.c.latencyS.toFixed(1), p.c.tokS.toFixed(1)].join(";")))];
  fs.writeFileSync(path.join(dir, `tirages-${corpus}.csv`), csv.join("\n") + "\n");
  const md = [
    `# Tirages répétés — ontoÉthique (${corpus}, température ${temperature}, ${runs} tirages, ${date})`, "",
    `Étapes : existences et évaluation des affects (${documents.length} document(s)), existences évaluées fixées. Référence des notes : moyenne des tirages Albert (pour Albert : moyenne des autres tirages). Valeurs : moyenne ± écart-type entre tirages.`, "",
    `| Modèle | Tirages | Existences (par tirage) | Recouvr. existences réf. | Écart moy. réf. | Accord signe réf. |${human.size ? " Écart moy. humain | Accord signe humain |" : ""} Schéma OK | Durée/tirage (s) | Tokens/s |`,
    `|---|---|---|---|---|---|${human.size ? "---|---|" : ""}---|---|---|`,
    ...rows.map(({ s, draws, per }) => `| ${s.label} | ${draws} | ${per.map(p => p.nEx).join(", ") || "—"} | ${ms(per.map(p => p.overlapRef), 2)} | ${ms(per.map(p => p.vsRef?.mae))} | ${ms(per.map(p => p.vsRef?.agree), 2)} |` +
      `${human.size ? ` ${ms(per.map(p => p.vsHuman?.mae))} | ${ms(per.map(p => p.vsHuman?.agree), 2)} |` : ""}` +
      ` ${per.reduce((n, p) => n + p.c.schemaOk, 0)}/${per.reduce((n, p) => n + p.c.schemaTotal, 0)} | ${ms(per.map(p => p.c.latencyS), 0)} | ${ms(per.map(p => p.c.tokS))} |`),
    "", "## Moteur Ollama", "",
    ...Object.entries(ps).filter(([, v]) => v).flatMap(([k, v]) => [`**${k}**`, "```", v!, "```", ""]),
  ];
  fs.writeFileSync(path.join(dir, `tirages-${corpus}.md`), md.join("\n") + "\n");
  console.log(`✅ ${path.join(dir, `tirages-${corpus}.md`)}`);
}

main().catch(e => { console.error("❌", (e as Error).message); process.exit(1); });
