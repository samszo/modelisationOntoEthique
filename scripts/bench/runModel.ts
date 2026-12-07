// Passe d'un modèle sur les entrées du banc : existences, pulsations (existences fixées), synthèse de l'ADA.
// Lancé par bench.ts dans un processus à part : le fournisseur (Albert ou serveur local compatible OpenAI) est fixé
// à l'import de src/config/models.ts, d'où des fichiers de configuration temporaires passés par l'environnement.
// Usage : tsx scripts/bench/runModel.ts <entrées.json> <sortie.json> <fournisseur> <modèle>
import fs from "fs";
import os from "os";
import path from "path";
import dotenv from "dotenv";

const [inputFile, outFile, provider, modelId, temperatureArg] = process.argv.slice(2);
// température facultative (tirages du banc) ; sans elle, comme l'application, celle par défaut du modèle
const temperature = temperatureArg ? Number(temperatureArg) : undefined;
if (!inputFile || !outFile || !provider || !modelId) throw new Error("usage : runModel.ts <entrées> <sortie> <fournisseur> <modèle>");

// connexions de l'application (.env.ontoethique surcharge .env), comme le serveur de l'interface
const root = path.resolve(__dirname, "../..");
for (const f of [".env", ".env.ontoethique"]) {
  const file = path.join(root, f);
  if (fs.existsSync(file)) Object.assign(process.env, dotenv.parse(fs.readFileSync(file)));
}
const albert = /albert\.api\.etalab\.gouv\.fr/.test(provider);
// la clé Albert n'est jamais envoyée à un autre serveur
if (!albert) delete process.env.ALBERT_API_KEY;

// serveur local : un grand modèle dense peut mettre plus de 5 minutes avant de répondre (délai par défaut de fetch) ;
// au-delà de BENCH_LOCAL_TIMEOUT_MIN (20 min par défaut), la génération est considérée comme partie en boucle :
// la connexion est coupée (Ollama abandonne la génération) et l'appel compte comme un échec
if (!albert) {
  const { Agent, setGlobalDispatcher } = require("undici");
  const timeout = Number(process.env.BENCH_LOCAL_TIMEOUT_MIN || 20) * 60_000;
  setGlobalDispatcher(new Agent({ headersTimeout: timeout, bodyTimeout: timeout }));
}

// configurations propres au banc : fournisseur et modèle, aucune surcharge d'agent (textes par défaut)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bench-onto-"));
const models = { provider, analytics: modelId, fast: modelId };
fs.writeFileSync(path.join(tmp, "workflow.json"), JSON.stringify({ models }));
fs.writeFileSync(path.join(tmp, "ontoethique.json"), JSON.stringify({ models: { analytics: modelId, fast: modelId } }));
fs.writeFileSync(path.join(tmp, "agents.json"), "{}");
process.env.WORKFLOW_CONFIG_FILE = path.join(tmp, "workflow.json");
process.env.ONTOETHIQUE_CONFIG_FILE = path.join(tmp, "ontoethique.json");
process.env.AGENTS_CONFIG_FILE = path.join(tmp, "agents.json");

type Call = { ok: boolean; error?: string; latencyMs: number; inputTokens: number; outputTokens: number; reasoningTokens: number; schemaOk?: boolean };

const callOf = (started: number, usage: any, extra: Partial<Call> = {}): Call => ({
  ok: true, latencyMs: Date.now() - started,
  inputTokens: Number(usage?.inputTokens ?? usage?.promptTokens ?? 0) || 0,
  outputTokens: Number(usage?.outputTokens ?? usage?.completionTokens ?? 0) || 0,
  reasoningTokens: Number(usage?.reasoningTokens ?? usage?.outputTokenDetails?.reasoningTokens ?? 0) || 0,
  ...extra,
});
const failed = (started: number, e: unknown): Call => ({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 500), latencyMs: Date.now() - started, inputTokens: 0, outputTokens: 0, reasoningTokens: 0 });

async function main() {
  const { askAgent } = await import("../../src/agents/ask");
  const { existencesAgent, EXISTENCES_PROMPT } = await import("../../src/agents/existencesAgent");
  const { affectsAgent, AFFECTS_PROMPT } = await import("../../src/agents/affectsAgent");
  const { ontoEthiqueConfig: config } = await import("../../src/config/ontoethique");
  const { articleExample } = await import("../../src/lib/ontoethique/example");
  const { computeMetrics } = await import("../../src/lib/ontoethique/metrics");
  const { adaSynthesis } = await import("../../src/lib/ontoethique/synthesis");
  const P = await import("../../src/lib/ontoethique/prompts");
  const { slug } = await import("../../src/lib/ontoethique/model");

  const input = JSON.parse(fs.readFileSync(inputFile!, "utf-8"));
  const stages: string[] = input.stages ?? ["existences", "pulsations", "ada"];
  const out: any = { provider: albert ? "albert" : provider, model: modelId, temperature: temperature ?? null, date: new Date().toISOString(), corpus: input.corpus, stages: {} };
  const save = () => fs.writeFileSync(outFile!, JSON.stringify(out, null, 2));
  const documents = input.documents;
  const example = articleExample("bench", config);

  // 1. existences : même gabarit que l'étape « existences » (sans auto-évaluations)
  if (stages.includes("existences")) {
    console.log(`🧠 [${modelId}] Ontologue des existences (${documents.length} document(s))...`);
    const prompt = P.fillTemplate(EXISTENCES_PROMPT, {
      activite: P.formatActivity(input.activity), genres: P.formatKinds(config), dimensions: P.formatDimensions(config),
      max: String(config.analysis.maxExistences), auto_evaluations: "",
      documents: documents.map((a: any, i: number) => P.formatDocument(a, i + 1, config, config.analysis.existencesCharsPerDocument)).join("\n\n"),
    });
    const schema = P.existencesSchema(config);
    const started = Date.now();
    try {
      const { object, usage } = await askAgent(existencesAgent, { model: modelId!, source: "bench existences", schema, prompt, temperature });
      out.stages.existences = { call: callOf(started, usage, { schemaOk: schema.safeParse(object).success }), existences: object?.existences ?? [] };
    } catch (e) {
      out.stages.existences = { call: failed(started, e), existences: [] };
    }
    save();
  }

  // 2. pulsations : existences fixées (celles de l'exemple) pour que chaque modèle évalue exactement la même chose
  if (stages.includes("pulsations")) {
    // sans existences fixées (passe de référence sur une collection) : celles que le modèle vient d'identifier
    const kindIds = new Set(config.kinds.map((k: any) => k.id));
    const existences = input.existences ?? (out.stages.existences?.existences ?? []).map((x: any) => ({
      id: slug(x.id || x.name), name: String(x.name || x.id), kind: kindIds.has(slug(String(x.kind ?? ""))) ? slug(String(x.kind)) : "environnement",
      description: x.description || undefined, dimensions: {}, cribles: x.cribles ?? [], origin: "agent",
    }));
    if (!existences.length) throw new Error("aucune existence pour l'évaluation des affects");
    const common = { activite: P.formatActivity(input.activity), existences: P.formatExistences(existences, config), grille: P.formatGrid(config), valeurs: P.formatValues(config) };
    const schema = P.pulsationsSchema(config);
    out.stages.pulsations = { existences, documents: [] };
    for (const [i, a] of documents.entries()) {
      console.log(`🧠 [${modelId}] Évaluateur des affects — [D${i + 1}] ${a.title}`);
      const started = Date.now();
      try {
        const { object, usage } = await askAgent(affectsAgent, {
          model: modelId!, source: "bench pulsations", schema, temperature, prompt: P.fillTemplate(AFFECTS_PROMPT, { ...common, document: P.formatDocument(a, i + 1, config) }),
        });
        out.stages.pulsations.documents.push({ key: a.zoteroKey, call: callOf(started, usage, { schemaOk: schema.safeParse(object).success }), pulsations: object?.pulsations ?? [] });
      } catch (e) {
        out.stages.pulsations.documents.push({ key: a.zoteroKey, call: failed(started, e), pulsations: [] });
      }
      save();
    }
  }

  // 3. synthèse de l'ADA sur le modèle de l'exemple de l'article (même modèle et mêmes indicateurs pour tous)
  if (stages.includes("ada")) {
    console.log(`🧠 [${modelId}] ADA onto-éthique (synthèse)...`);
    const started = Date.now();
    try {
      const { text, usage } = await adaSynthesis(example, computeMetrics(example, config), config, "bench ada");
      out.stages.ada = { call: callOf(started, usage), text };
    } catch (e) {
      out.stages.ada = { call: failed(started, e), text: "" };
    }
    save();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`✅ [${modelId}] ${outFile}`);
}

main().catch(e => { console.error("❌", (e as Error).message); process.exit(1); });
