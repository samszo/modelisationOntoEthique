// Serveur d'une application cliente : paramètres (.env + configuration), lancement, suivi et résultats
// Un serveur par application, chacun avec son port, ses connexions, sa configuration et son traitement en cours :
//   npm run ui:ontoethique → ontoÉthique (onto-ethique), http://127.0.0.1:ONTOETHIQUE_PORT (7280)
import http from "http";
import fs from "fs";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import dotenv from "dotenv";
import { defaultWorkflowConfig } from "../config";
import { defaultOntoEthiqueConfig, ONTOETHIQUE_CONFIG_FILE } from "../config/ontoethique";
import { ontoEthiqueRoutes } from "./ontoethiqueRoutes";
import { econetworkRoutes } from "./econetworkRoutes";
import { ecospaceRoutes } from "./ecospaceRoutes";
import { ecotextRoutes } from "./ecotextRoutes";
import { itemAssistRoutes } from "./itemAssistRoutes";
import { AGENTS, DIAGRAMS, type AgentInfo } from "../workflow/diagrams";
import { readAgentOverrides, writeAgentOverride, AGENTS_CONFIG_FILE } from "../agents/overrides";
import { agentEstimate, otherUsage, usageMatcher, usageRuns } from "../lib/metrics/usageHistory";
import { mergeConfig, readConfigOverride, writeConfigOverride } from "../config/store";
import { Zotero } from "../lib/zotero/zotero";
import { Omk } from "../lib/omeka/omk";
import { isProxied, omekaWebBase, proxyOmeka } from "../lib/omeka/proxy";

// ROOT : répertoire de données (.env, fichiers de configuration, résultats) = répertoire courant
// APP_DIR : code du projet (identique à ROOT en local, distinct dans le conteneur Docker)
const ROOT = process.cwd();
const APP_DIR = path.resolve(__dirname, "..", "..");
const PUBLIC_DIR = path.join(__dirname, "public");
const TSX = path.join(APP_DIR, "node_modules", ".bin", "tsx");

// ==========================================
// Applications et paramétrage propre à chaque serveur
// ==========================================
const ONTOETHIQUE_ENV_FILE = process.env.ONTOETHIQUE_ENV_FILE || ".env.ontoethique";
const APPS = {
  ontoethique: {
    label: "ontoÉthique",
    script: path.join(APP_DIR, "src", "runners", "ontoethique.ts"),
    page: "ontoethique.html",
    // fichiers de connexion : le dernier reçoit les modifications, les précédents fournissent les valeurs héritées
    // (.env.ontoethique surcharge .env : connexions propres à l'application)
    envFiles: [".env", ONTOETHIQUE_ENV_FILE],
    portKey: "ONTOETHIQUE_PORT", hostKey: "ONTOETHIQUE_HOST", defaultPort: 7280,
    // adresse publique de cette application (liens depuis les autres applications)
    urlKey: "ONTOETHIQUE_URL",
  },
} as const;
type AppName = keyof typeof APPS;

const APP_ARG = process.argv[2] || process.env.WORKFLOW_APP || "ontoethique";
if (!(APP_ARG in APPS)) {
  console.error(`Application inconnue : ${APP_ARG} (attendu : ${Object.keys(APPS).join(", ")})`);
  process.exit(1);
}
const APP = APP_ARG as AppName;
const APP_DEF = APPS[APP];
const ENV_PATHS = APP_DEF.envFiles.map(f => path.join(ROOT, f));
const ENV_FILE = ENV_PATHS[ENV_PATHS.length - 1]!;

// variables d'environnement gérées par l'interface
const ENV_FIELDS = [
  { key: "ALBERT_API_KEY", label: "Clé API Albert", secret: true, group: "Albert", help: "Clé de l'API Albert (Etalab) pour les modèles de langage." },
  { key: "ZOTERO_API_KEY", label: "Clé API Zotero", secret: true, group: "Zotero", help: "À créer sur https://www.zotero.org/settings/keys (lecture de la bibliothèque)." },
  { key: "ZOTERO_USER_ID", label: "Identifiant utilisateur Zotero", group: "Zotero", help: "Visible sur la page des clés Zotero (« Your userID for use in API calls »)." },
  { key: "ZOTERO_GROUP_ID", label: "Identifiant du groupe Zotero", group: "Zotero", help: "Facultatif : bibliothèque de groupe (traces et auto-évaluations de plusieurs participants). Vide = bibliothèque personnelle." },
  { key: "OMKS_API_URL", label: "URL de l'API Omeka S", group: "Omeka S", help: "Ex. https://mon-omeka.fr/api" },
  { key: "OMKS_KEY_IDENTITY", label: "Identité de la clé Omeka S", group: "Omeka S", help: "Clé API d'un utilisateur Omeka S (Utilisateur > Clés API)." },
  { key: "OMKS_KEY_CREDENTIAL", label: "Secret de la clé Omeka S", secret: true, group: "Omeka S" },
  { key: APP_DEF.portKey, label: "Port de cette interface", group: "Interface", help: `Pris en compte au prochain lancement du serveur (${APP_DEF.defaultPort} par défaut).` },
];
const SECRET_KEYS = new Set(ENV_FIELDS.filter(f => f.secret).map(f => f.key));

// ==========================================
// .env et configuration
// ==========================================

const parseEnv = (file: string): Record<string, string> => (fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {});

// connexions de ce serveur : fichiers fusionnés dans l'ordre (le dernier l'emporte)
function readEnv(): Record<string, string> {
  return Object.assign({}, ...ENV_PATHS.map(parseEnv));
}

// connexions de ce serveur dans son environnement (appels directs aux agents et à Omeka S depuis les routes)
// (les variables déjà fixées au lancement — ports, adresses de débogage, Docker — gardent leur valeur)
const LAUNCH_ENV = new Set(Object.keys(process.env));
const syncEnv = () => { for (const [k, v] of Object.entries(readEnv())) if (v && !LAUNCH_ENV.has(k)) process.env[k] = v; };
syncEnv();
// valeurs héritées des fichiers précédents (.env)
const inheritedEnv = (): Record<string, string> => Object.assign({}, ...ENV_PATHS.slice(0, -1).map(parseEnv));

// met à jour le fichier de connexion de ce serveur en conservant les commentaires et les autres variables ;
// une valeur identique à la valeur héritée n'est pas recopiée (elle suit alors les modifications du fichier commun)
function writeEnv(input: Record<string, string>) {
  const base = inheritedEnv();
  const own = parseEnv(ENV_FILE);
  const values = Object.fromEntries(Object.entries(input).filter(([k, v]) => k in own || (base[k] ?? "") !== v));
  // rien de propre à écrire : on ne crée pas de fichier vide
  if (!Object.keys(values).length && !fs.existsSync(ENV_FILE)) return;
  const lines = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf-8").split("\n") : [];
  const done = new Set<string>();
  const format = (v: string) => (/[\s#"'=]/.test(v) ? JSON.stringify(v) : v);
  const out = lines.map(line => {
    const m = /^\s*([A-Z0-9_]+)\s*=/.exec(line);
    if (m && m[1]! in values) {
      done.add(m[1]!);
      return `${m[1]}=${format(values[m[1]!]!)}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(values)) if (!done.has(k)) out.push(`${k}=${format(v)}`);
  fs.writeFileSync(ENV_FILE, out.join("\n").replace(/\n*$/, "\n"), "utf-8");
}

// configuration du socle (modèles, coûts, termes Omeka S) et de l'application de ce serveur
const currentConfig = () => mergeConfig(defaultWorkflowConfig, readConfigOverride());
const currentOntoEthiqueConfig = () => mergeConfig(defaultOntoEthiqueConfig, readConfigOverride(ONTOETHIQUE_CONFIG_FILE));
const APP_CONFIG = ({
  ontoethique: { current: currentOntoEthiqueConfig, defaults: defaultOntoEthiqueConfig as any, file: ONTOETHIQUE_CONFIG_FILE },
} as Record<AppName, { current: () => any; defaults: any; file: string }>)[APP];

// adresses des applications (liens entre elles) : adresse publique si définie, sinon port local
function appUrls() {
  const env = Object.assign({}, ...[".env", ONTOETHIQUE_ENV_FILE].map(f => parseEnv(path.join(ROOT, f))));
  return Object.fromEntries((Object.keys(APPS) as AppName[]).map(a => {
    const d = APPS[a];
    return [a, { label: d.label, url: env[d.urlKey] || process.env[d.urlKey] || `http://127.0.0.1:${env[d.portKey] || d.defaultPort}` }];
  }));
}

// modèles par rôle de l'application de ce serveur (onglet Workflow)
function roleModels() {
  const wf = currentConfig();
  const onto = currentOntoEthiqueConfig();
  return { analytique: onto.models.analytics ?? wf.models.analytics, rapide: onto.models.fast ?? wf.models.fast, vision: wf.models.fast };
}

// ==========================================
// Exécution du workflow (processus enfant : configuration et connexions relues à chaque lancement)
// ==========================================

// traitements secondaires d'une application (lanceur et arguments), lancés par POST /api/run?task=
const TASKS: Partial<Record<AppName, Record<string, { label: string; args: string[] }>>> = {};

interface Run {
  id: number;
  app: AppName;
  task?: string | undefined;
  status: "running" | "success" | "failed" | "stopped";
  startedAt: number;
  endedAt?: number;
  logs: string[];
  child?: ChildProcess | undefined;
}
let run: Run | null = null;
let runCounter = 0;
const listeners = new Set<http.ServerResponse>();
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

function broadcast(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of listeners) res.write(payload);
}

function runState() {
  return run && { id: run.id, app: run.app, task: run.task ?? null, label: run.task ? TASKS[run.app]?.[run.task]?.label ?? run.task : APPS[run.app].label, status: run.status, startedAt: run.startedAt, endedAt: run.endedAt, lines: run.logs.length };
}

function startRun(app: AppName = APP, task?: string): Run {
  const r: Run = { id: ++runCounter, app, task, status: "running", startedAt: Date.now(), logs: [] };
  run = r;
  const child = spawn(TSX, task ? TASKS[app]![task]!.args : [APPS[app].script], {
    cwd: ROOT,
    env: { ...process.env, ...readEnv(), FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  r.child = child;
  let partial = "";
  const onData = (chunk: Buffer) => {
    const text = partial + stripAnsi(chunk.toString("utf-8"));
    const lines = text.split("\n");
    partial = lines.pop() ?? "";
    for (const line of lines) {
      r.logs.push(line);
      if (r.logs.length > 20000) r.logs.shift();
      broadcast("log", line);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("close", code => {
    if (partial) {
      r.logs.push(partial);
      broadcast("log", partial);
    }
    if (r.status === "running") {
      // le lanceur ne quitte pas toujours en erreur si le workflow échoue : on lit le statut dans les logs
      const failed = code !== 0 || r.logs.some(l => l.includes("❌ Le workflow a échoué"));
      r.status = failed ? "failed" : "success";
    }
    r.endedAt = Date.now();
    r.child = undefined;
    broadcast("status", runState());
  });
  broadcast("status", runState());
  return r;
}

// ==========================================
// Tests de connexion
// ==========================================

async function checkConnections() {
  const env = readEnv();
  const result: Record<string, { ok: boolean; message: string }> = {};

  try {
    const res = await fetch(`${currentConfig().models.provider}/models`, { headers: { Authorization: `Bearer ${env.ALBERT_API_KEY}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    result.albert = { ok: true, message: `${data.data?.length ?? 0} modèle(s) disponible(s)` };
  } catch (e) {
    result.albert = { ok: false, message: (e as Error).message };
  }

  try {
    if (!env.ZOTERO_API_KEY || !(env.ZOTERO_USER_ID || env.ZOTERO_GROUP_ID)) throw new Error("clé ou identifiant manquant");
    const collections = await new Zotero(env.ZOTERO_USER_ID ?? "", env.ZOTERO_API_KEY, env.ZOTERO_GROUP_ID || undefined).collections();
    result.zotero = { ok: true, message: `${collections.length} collection(s) dans la bibliothèque ${env.ZOTERO_GROUP_ID ? `du groupe ${env.ZOTERO_GROUP_ID}` : "personnelle"}` };
  } catch (e) {
    result.zotero = { ok: false, message: (e as Error).message };
  }

  try {
    if (!env.OMKS_API_URL) throw new Error("URL manquante");
    if (!env.OMKS_KEY_IDENTITY || !env.OMKS_KEY_CREDENTIAL) throw new Error("clé d'API incomplète (identité et secret requis)");
    const omk = new Omk({ api: env.OMKS_API_URL, ident: env.OMKS_KEY_IDENTITY, key: env.OMKS_KEY_CREDENTIAL, vocabs: [] });
    const vocabs = await omk.request(omk.url("vocabularies", { per_page: 100 }));
    const prefixes = vocabs.map((v: any) => v["o:prefix"]);
    const missing = currentConfig().omeka.vocabs.filter(v => !prefixes.includes(v));

    // Vérification de la clé sans aucun effet : Omeka ignore une clé invalide en lecture (requête traitée comme
    // anonyme), on demande donc la modification d'un item qui ne peut pas exister. Omeka contrôle les droits avant
    // de chercher l'item : 403 = clé refusée ou droits insuffisants, 404 = clé valide avec droit d'écriture.
    let keyStatus = "";
    try {
      await omk.request(omk.url("items/2147483647"), "PATCH", {});
      keyStatus = "clé valide";
    } catch (e) {
      const msg = (e as Error).message;
      if (/ : 404 /.test(msg)) keyStatus = "clé valide, droits d'écriture";
      else if (/ : 403 /.test(msg)) {
        throw new Error("clé d'API refusée ou droits insuffisants : vérifier l'identité et le secret de la clé, et que son utilisateur a au moins le rôle Auteur");
      } else throw e;
    }
    result.omeka = {
      ok: missing.length === 0,
      message: missing.length
        ? `${keyStatus} ; vocabulaire(s) manquant(s) : ${missing.join(", ")}`
        : `${keyStatus} ; vocabulaires : ${prefixes.join(", ")}`,
    };
  } catch (e) {
    result.omeka = { ok: false, message: (e as Error).message };
  }
  return result;
}

// client Omeka S construit avec les connexions de ce serveur ; gardé 5 minutes pour les mêmes connexions : son
// initialisation relit propriétés, classes et templates (une quinzaine de requêtes)
let omkCache: { key: string; at: number; omk: Promise<Omk> } | null = null;
async function serverOmk() {
  const env = readEnv();
  if (!env.OMKS_API_URL || !env.OMKS_KEY_IDENTITY || !env.OMKS_KEY_CREDENTIAL) throw new Error("Connexion Omeka S incomplète (page Paramètres)");
  const vocabs = currentConfig().omeka.vocabs;
  const key = JSON.stringify([env.OMKS_API_URL, env.OMKS_KEY_IDENTITY, env.OMKS_KEY_CREDENTIAL, vocabs]);
  if (!omkCache || omkCache.key !== key || Date.now() - omkCache.at > 300_000) {
    const omk = new Omk({ api: env.OMKS_API_URL, ident: env.OMKS_KEY_IDENTITY, key: env.OMKS_KEY_CREDENTIAL, vocabs });
    omkCache = { key, at: Date.now(), omk: omk.init().then(() => omk) };
    omkCache.omk.catch(() => { omkCache = null; });
  }
  return omkCache.omk;
}

// ==========================================
// Serveur HTTP
// ==========================================

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readBody(req: http.IncomingMessage): Promise<any> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw new Error("Requête trop volumineuse");
  }
  return body ? JSON.parse(body) : {};
}

// textes par défaut d'un agent
const agentDefaults = (id: string): AgentInfo => AGENTS[id]!;

const routes: Record<string, (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<void> | void> = {
  "GET /": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, APP_DEF.page)));
  },

  // page des paramètres de connexion (commune aux applications, connexions du serveur qui la sert)
  "GET /parametres": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "settings.html")));
  },

  // ==========================================
  // Workflow de l'application : diagramme des étapes et agents, textes des agents (agents.config.json)
  // ==========================================
  "GET /api/workflow": (_req, res) => {
    const diagram = DIAGRAMS[APP as keyof typeof DIAGRAMS];
    if (!diagram) return sendJson(res, 404, { error: "Pas de workflow pour cette application" });
    const ids = [...new Set([...diagram.stages.flat(), ...diagram.outside].flatMap(s => s.agents ?? []))];
    const overrides = readAgentOverrides();
    const allModels = roleModels();
    // modèles utilisés par les agents et les étapes de ce workflow
    const roles = new Set([...ids.map(id => AGENTS[id]!.model), ...[...diagram.stages.flat(), ...diagram.outside].flatMap(s => (s.model ? [s.model] : []))]);
    const models = Object.fromEntries(Object.entries(allModels).filter(([role]) => roles.has(role as keyof typeof allModels)));
    const defaultModel = (id: string) => allModels[AGENTS[id]!.model];
    // coût estimé : consommation des exécutions passées (historique et rapports), sinon estimation par défaut
    const runs = usageRuns(path.join(ROOT, "resultats"));
    const workflowAgents = new Set(diagram.stages.flat().flatMap(s => s.agents ?? []));
    sendJson(res, 200, {
      ...diagram,
      models,
      configFile: path.relative(ROOT, AGENTS_CONFIG_FILE),
      costs: currentConfig().costs,
      // traitements sans agent d'une exécution du workflow (extraction…) : consommation moyenne
      other: otherUsage(runs, APP, src => Object.values(AGENTS).some(a => usageMatcher(a.usageTag, a.legacyUsage)(src))),
      agents: Object.fromEntries(ids.map(id => {
        const a = agentDefaults(id);
        const o = overrides[id] ?? {};
        return [id, {
          ...a, defaults: { instructions: a.instructions, prompt: a.prompt, model: defaultModel(id) },
          instructions: o.instructions || a.instructions, prompt: a.prompt === undefined ? undefined : o.prompt || a.prompt,
          modelId: o.model || defaultModel(id), inWorkflow: workflowAgents.has(id),
          usage: agentEstimate(runs, usageMatcher(a.usageTag, a.legacyUsage), a.estimate),
          modified: !!(o.instructions || o.prompt || o.model),
        }];
      })),
    });
  },

  // enregistre les textes et le modèle d'un agent ({ id, instructions, prompt, model }) ; reset:true rétablit ceux par défaut
  "POST /api/workflow/agent": async (req, res) => {
    const { id, instructions, prompt, model, reset } = await readBody(req);
    if (!AGENTS[id]) return sendJson(res, 404, { error: `Agent inconnu : ${id}` });
    const a = agentDefaults(id);
    const kept = writeAgentOverride(id, reset ? {} : { instructions, prompt, model: String(model ?? "").trim() || undefined }, { instructions: a.instructions, prompt: a.prompt, model: roleModels()[a.model] });
    sendJson(res, 200, { ok: true, modified: Object.keys(kept).length > 0 });
  },

  // module du diagramme (partagé par les pages des applications)
  "GET /workflowDiagram.js": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "workflowDiagram.js")));
  },

  // module de la description textuelle d'un écosystème (EcoSpace)
  "GET /ecotext.js": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "ecotext.js")));
  },
  // module du journal de la génération (jdc:pipeline) dans les détails (EcoSpace, EcoNetwork)
  "GET /pipelineJournal.js": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "pipelineJournal.js")));
  },
  // module de l'assistant de modification d'un item (EcoSpace, EcoNetwork)
  "GET /itemAssist.js": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "itemAssist.js")));
  },
  // module des formulaires générés depuis les resource templates
  "GET /templateForm.js": (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC_DIR, "templateForm.js")));
  },

  // application de ce serveur et adresses des applications
  "GET /api/apps": (_req, res) => sendJson(res, 200, { current: APP, apps: appUrls(), envFiles: APP_DEF.envFiles }),

  "GET /api/settings": (_req, res) => {
    const env = readEnv();
    const own = parseEnv(ENV_FILE);
    sendJson(res, 200, {
      // inherited : valeur reprise du fichier commun (.env) et non définie dans le fichier de ce serveur
      env: ENV_FIELDS.map(f => ({ ...f, value: f.secret ? "" : env[f.key] ?? "", isSet: !!env[f.key], inherited: ENV_PATHS.length > 1 && !(f.key in own) && !!env[f.key] })),
      envFile: path.relative(ROOT, ENV_FILE),
      config: APP_CONFIG.current(),
      defaults: APP_CONFIG.defaults,
      configFile: path.relative(ROOT, APP_CONFIG.file),
    });
  },

  "POST /api/settings": async (req, res) => {
    const { env = {}, config } = await readBody(req);
    // un secret laissé vide n'est pas modifié ; clear:true l'efface
    const values: Record<string, string> = {};
    for (const f of ENV_FIELDS) {
      const v = env[f.key];
      if (v === undefined) continue;
      if (SECRET_KEYS.has(f.key) && v.value === "" && !v.clear) continue;
      values[f.key] = String(v.value ?? "").trim();
    }
    writeEnv(values);
    syncEnv();
    const saved = config ? writeConfigOverride(APP_CONFIG.defaults, config, APP_CONFIG.file) : undefined;
    sendJson(res, 200, { ok: true, override: saved });
  },

  "POST /api/check": async (_req, res) => sendJson(res, 200, await checkConnections()),

  "GET /api/zotero/collections": async (_req, res) => {
    const env = readEnv();
    try {
      const zotero = new Zotero(env.ZOTERO_USER_ID ?? "", env.ZOTERO_API_KEY ?? "", env.ZOTERO_GROUP_ID || undefined);
      const collections = (await zotero.collections()).map((c: any) => ({
        key: c.key, name: c.data.name, parent: c.data.parentCollection || null, items: c.meta?.numItems ?? null,
      }));
      sendJson(res, 200, collections);
    } catch (e) {
      sendJson(res, 502, { error: (e as Error).message });
    }
  },

  // collections d'une bibliothèque en cours de saisie (valeurs du formulaire non encore enregistrées) :
  // identifiant utilisateur, groupe, et clé si une nouvelle clé a été tapée ; sinon valeurs enregistrées
  "POST /api/zotero/collections": async (req, res) => {
    const env = readEnv();
    const body = await readBody(req);
    const userId = String(body.userId ?? env.ZOTERO_USER_ID ?? "").trim();
    const groupId = String(body.groupId ?? env.ZOTERO_GROUP_ID ?? "").trim();
    const apiKey = String(body.apiKey || env.ZOTERO_API_KEY || "").trim();
    const library = groupId ? `du groupe ${groupId}` : userId ? `personnelle (utilisateur ${userId})` : "";
    try {
      if (!apiKey || !(userId || groupId)) throw new Error("clé ou identifiant Zotero manquant");
      const zotero = new Zotero(userId, apiKey, groupId || undefined);
      const collections = (await zotero.collections()).map((c: any) => ({
        key: c.key, name: c.data.name, parent: c.data.parentCollection || null, items: c.meta?.numItems ?? null,
      }));
      sendJson(res, 200, { collections, library });
    } catch (e) {
      sendJson(res, 502, { error: (e as Error).message, library });
    }
  },

  "GET /api/albert/models": async (_req, res) => {
    const env = readEnv();
    try {
      const r = await fetch(`${currentConfig().models.provider}/models`, { headers: { Authorization: `Bearer ${env.ALBERT_API_KEY}` } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: any = await r.json();
      sendJson(res, 200, (data.data ?? []).map((m: any) => ({ id: m.id, type: m.type ?? null })));
    } catch (e) {
      sendJson(res, 502, { error: (e as Error).message });
    }
  },

  "POST /api/run": (_req, res, url) => {
    const app = url.searchParams.get("app") ?? APP;
    if (app !== APP) return sendJson(res, 400, { error: `Ce serveur lance ${APP_DEF.label} ; ${APPS[app as AppName]?.label ?? app} a son propre serveur.` });
    if (run?.status === "running") return sendJson(res, 409, { error: "Un traitement est déjà en cours." });
    const task = url.searchParams.get("task") ?? undefined;
    if (task && !TASKS[APP]?.[task]) return sendJson(res, 400, { error: `Traitement inconnu : ${task}` });
    startRun(APP, task);
    sendJson(res, 200, runState());
  },

  "POST /api/run/stop": (_req, res) => {
    if (run?.child) {
      run.status = "stopped";
      run.child.kill("SIGTERM");
    }
    sendJson(res, 200, runState());
  },

  "GET /api/run": (_req, res) => sendJson(res, 200, runState()),

  // flux des logs (Server-Sent Events) : historique du traitement en cours puis lignes en direct
  "GET /api/run/events": (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`event: status\ndata: ${JSON.stringify(runState())}\n\n`);
    for (const line of run?.logs ?? []) res.write(`event: log\ndata: ${JSON.stringify(line)}\n\n`);
    listeners.add(res);
    req.on("close", () => listeners.delete(res));
  },
};

// ontoÉthique : routes dans un module dédié
const ONTOETHIQUE_ROUTES = ontoEthiqueRoutes({
  root: ROOT, readEnv, config: currentOntoEthiqueConfig, defaults: defaultOntoEthiqueConfig, configFile: ONTOETHIQUE_CONFIG_FILE,
  costs: () => currentConfig().costs, serverOmk, sendJson, readBody,
});
Object.assign(routes, ONTOETHIQUE_ROUTES);
// IHM EcoNetwork : modélisation pas à pas d'un écosystème de connaissances, servie par le serveur ontoÉthique
const ECONETWORK_ROUTES = econetworkRoutes({ publicDir: PUBLIC_DIR, readEnv, config: currentOntoEthiqueConfig, serverOmk, sendJson, readBody });
Object.assign(routes, ECONETWORK_ROUTES);
// IHM EcoSpace : écosystème de connaissances dans un espace 3D (grille hexagonale), servie par le serveur ontoÉthique
const ECOSPACE_ROUTES = ecospaceRoutes({ root: ROOT, publicDir: PUBLIC_DIR, readEnv, config: currentOntoEthiqueConfig, serverOmk, sendJson, readBody });
Object.assign(routes, ECOSPACE_ROUTES);
// EcoSpace : nouvel écosystème depuis une description textuelle (autocomplétion, agents de suggestion et de modélisation)
const ECOTEXT_ROUTES = ecotextRoutes({ config: currentOntoEthiqueConfig, costs: () => currentConfig().costs, serverOmk, sendJson, readBody });
Object.assign(routes, ECOTEXT_ROUTES);
// assistant de la fenêtre de modification d'un item (EcoSpace, EcoNetwork) : propositions conformes au modèle onto-éthique
const ASSIST_ROUTES = itemAssistRoutes({ config: currentOntoEthiqueConfig, costs: () => currentConfig().costs, serverOmk, sendJson, readBody });
Object.assign(routes, ASSIST_ROUTES);

// routes propres à une application (les autres sont communes à tous les serveurs)
const APP_ONLY: Record<string, AppName> = {
  ...Object.fromEntries([...Object.keys(ONTOETHIQUE_ROUTES), ...Object.keys(ECONETWORK_ROUTES), ...Object.keys(ECOSPACE_ROUTES), ...Object.keys(ECOTEXT_ROUTES), ...Object.keys(ASSIST_ROUTES)].map(k => [k, "ontoethique" as AppName])),
};

// documentation HTML générée par npm run docs (docs/html)
const DOCS_DIR = path.join(APP_DIR, "docs", "html");
function serveDocs(res: http.ServerResponse, pathname: string) {
  const name = path.basename(pathname.replace(/^\/docs\/?/, "") || "index.html");
  const file = path.join(DOCS_DIR, name);
  if (!name.endsWith(".html") || !fs.existsSync(file)) return sendJson(res, 404, { error: "Page de documentation introuvable (lancer npm run docs)" });
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(publicDocAddresses(name, fs.readFileSync(file, "utf-8")));
}

// documentation servie : dans les pages destinées aux utilisateurs (accueil, guide), les adresses locales des
// applications (http://127.0.0.1:7280…) remplacées par leurs adresses publiques (ONTOETHIQUE_URL…).
// Le guide d'installation garde les adresses locales : elles y désignent les serveurs vus de la machine (Apache, Docker).
const PUBLIC_DOC_PAGES = new Set(["index.html", "utilisateur.html"]);
function publicDocAddresses(page: string, html: string) {
  if (!PUBLIC_DOC_PAGES.has(page)) return html;
  const urls = appUrls();
  for (const a of Object.keys(APPS) as AppName[]) {
    const url = urls[a]?.url?.replace(/\/+$/, "");
    if (!url || /\/\/(127\.|localhost|\[::1\])/.test(url)) continue;
    html = html.replace(new RegExp(`https?://(?:127\\.0\\.0\\.1|localhost):${APPS[a].defaultPort}(?![0-9])`, "g"), url);
  }
  return html;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "GET" && (url.pathname === "/docs" || url.pathname.startsWith("/docs/"))) {
    if (url.pathname === "/docs") { res.writeHead(302, { Location: "/docs/" }); return res.end(); }
    return serveDocs(res, url.pathname);
  }
  // interface web d'Omeka S servie sous son propre chemin (iframe « détails » d'EcoNetwork, même origine)
  if (currentOntoEthiqueConfig().econetwork.omekaProxy) {
    const omeka = omekaWebBase(readEnv().OMKS_API_URL);
    if (omeka && isProxied(url.pathname, omeka.path)) return proxyOmeka(req, res, omeka.origin);
  }
  const key = `${req.method} ${url.pathname}`;
  const handler = routes[key];
  if (!handler || (APP_ONLY[key] && APP_ONLY[key] !== APP)) return sendJson(res, 404, { error: "Introuvable" });
  try {
    await handler(req, res, url);
  } catch (e) {
    if (!res.headersSent) sendJson(res, 500, { error: (e as Error).message });
  }
});

const port = Number(process.env[APP_DEF.portKey] || readEnv()[APP_DEF.portKey]) || APP_DEF.defaultPort;
// écoute locale par défaut : l'interface manipule des clés d'API
// (dans le conteneur Docker, HOST=0.0.0.0 et le port n'est publié que sur 127.0.0.1 de l'hôte)
const host = process.env[APP_DEF.hostKey] || process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log(`🖥️  ${APP_DEF.label} : http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port} (connexions : ${APP_DEF.envFiles.join(" + ")})`);
});
