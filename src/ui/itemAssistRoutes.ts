// Route de l'assistant de modification d'un item (EcoSpace, EcoNetwork) : contexte de l'item (valeurs, propriétés de
// son modèle, écosystème, items qui le désignent), analyse par item-assist-agent, propositions converties en valeurs
// de formulaire ; l'application des propositions retenues passe par POST /api/econetwork/item (page)
import http from "http";
import type { Omk } from "../lib/omeka/omk";
import type { OntoEthiqueConfig } from "../config/ontoethique";
import { askAgent } from "../agents/ask";
import { agentModelId, agentText } from "../agents/overrides";
import { itemAssistAgent, ITEM_ASSIST_PROMPT } from "../agents/itemAssistAgent";
import { buildTemplateForm } from "../lib/omeka/templateForm";
import { referencing } from "../lib/omeka/network";
import { managedTerms } from "../lib/ontoethique/omekaForms";
import { describeContext, describeFields, describeItem, ItemAssistSchema, resolveProposals, type Member } from "../lib/ontoethique/itemAssist";
import { appendUsageHistory } from "../lib/metrics/usageHistory";
import { estimateImpact } from "../lib/metrics/impact";
import type { UsageSummary } from "../lib/metrics/usage";

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<void> | void;
interface Ctx {
  config: () => OntoEthiqueConfig;
  costs: () => any;
  serverOmk: () => Promise<Omk>;
  sendJson: (res: http.ServerResponse, status: number, data: unknown) => void;
  readBody: (req: http.IncomingMessage) => Promise<any>;
}
const itemId = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new Error("Identifiant d'item invalide"); return n; };
const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? (vars[k] || "(aucun)") : m));

export function itemAssistRoutes(ctx: Ctx): Record<string, Handler> {
  const json = (fn: (req: http.IncomingMessage, url: URL) => Promise<unknown>): Handler => async (req, res, url) => {
    try { ctx.sendJson(res, 200, await fn(req, url)); } catch (e) { ctx.sendJson(res, 400, { error: (e as Error).message }); }
  };
  return {
    // analyse d'un item ({ item, eco? }) : diagnostic et propositions de modifications conformes au modèle onto-éthique
    "POST /api/assist/item": json(async req => {
      const b = await ctx.readBody(req), id = itemId(b.item), eco = b.eco != null && b.eco !== "" ? itemId(b.eco) : null;
      const config = ctx.config(), cfg = config.itemAssist, omk = await ctx.serverOmk();
      const item = await omk.request(omk.url(`items/${id}`));
      const templateId = item["o:resource_template"]?.["o:id"];
      if (!templateId) throw new Error("Cet item n'a pas de resource template : le modifier dans Omeka S");
      const templates = config.omekaForms.templates.map(t => ({ templateId: t.templateId, key: t.key }));
      const kindOf = (tid: number | null) => tid === config.econetwork.ecoTemplateId ? "écosystème" : templates.find(t => t.templateId === tid)?.key ?? "autre";
      const managed = new Set(managedTerms(config));
      // contexte : éléments de l'écosystème et items qui désignent l'item (en parallèle avec le modèle)
      const ep = config.econetwork.ecoProperty;
      const [form, ecoItems, refs] = await Promise.all([
        buildTemplateForm(omk, templateId),
        eco ? omk.getAllItems(`property[0][property]=${encodeURIComponent(ep)}&property[0][type]=res&property[0][text]=${eco}`).catch(() => []) : Promise.resolve([]),
        referencing(omk, id).catch(() => []),
      ]);
      const members: Member[] = (ecoItems as any[]).filter(i => i["o:id"] !== id).map(i => { const tid = i["o:resource_template"]?.["o:id"] ?? null; return { id: i["o:id"], title: String(i["o:title"] ?? ""), templateId: tid, kind: kindOf(tid) }; }).filter(m => m.title);
      const referrers = (refs as any[]).filter(r => r["o:id"] !== id).map(r => ({ title: String(r["o:title"] ?? r["o:id"]), kind: kindOf(r["o:resource_template"]?.["o:id"] ?? null),
        terms: Object.entries(r).filter(([k, vs]) => k.includes(":") && !k.startsWith("o:") && Array.isArray(vs) && (vs as any[]).some(v => v?.value_resource_id === id)).map(([k]) => k) })).filter(r => r.terms.length);
      const kind = kindOf(templateId);
      const prompt = fill(agentText("item-assist-agent", "prompt", ITEM_ASSIST_PROMPT), {
        element: describeItem(item, form, kind, managed),
        champs: describeFields(form, managed, templates, Number(cfg.maxOptions) || 40),
        sequences: config.omekaForms.powerTypes.map(t => `- ${t.label} (${t.id}) : ${t.sequence.map(s => `${s.name} [${s.term}]`).join(" → ")}`).join("\n"),
        contexte: describeContext(members, referrers, Number(cfg.maxContext) || 40),
        max: String(cfg.maxProposals),
      });
      const model = config.models.analytics, source = `Assistant de modélisation : ${kind} ${id} (itemAssistAgent)`;
      console.log(`🧠 Agent : itemAssistAgent (${kind} « ${item["o:title"]} »)`);
      const started = Date.now();
      const { object, usage } = await askAgent(itemAssistAgent, { model, source, prompt, schema: ItemAssistSchema });
      if (!object) throw new Error("Réponse du modèle illisible");
      const steps = templateId === config.omekaForms.powerTemplateId ? config.omekaForms.powerTypes.flatMap(t => t.sequence.map(s => ({ name: s.name, term: s.term }))) : [];
      const powerNames = config.omekaForms.powerTypes.flatMap(t => [t.id, t.label, t.label.replace(/^Pouvoir d(e |')/, "")]);
      const { proposals, dropped } = resolveProposals({ ...object, propositions: object.propositions.slice(0, Number(cfg.maxProposals) || 8) }, item, form, managed, members, templates, steps,
        { powerNames, typeTerm: config.omekaForms.powerTypeTerm, ecoTerm: ep });
      // consommation : historique (onglet coût) et impact renvoyé à la page
      const input = Number(usage?.inputTokens ?? usage?.promptTokens ?? 0) || 0, output = Number(usage?.outputTokens ?? usage?.completionTokens ?? 0) || 0;
      const entry = { source, model: agentModelId("item-assist-agent", model), calls: 1, inputTokens: input, outputTokens: output, reasoningTokens: 0, totalTokens: input + output, unknown: input + output ? 0 : 1 };
      const summary: UsageSummary = { entries: [entry], calls: 1, inputTokens: input, outputTokens: output, reasoningTokens: 0, totalTokens: input + output, unknown: entry.unknown };
      appendUsageHistory("ontoethique", summary, "assistant");
      const impact = estimateImpact(summary, ctx.costs());
      console.log(`✅ Assistant de modélisation : ${proposals.length} proposition(s)${dropped.length ? `, ${dropped.length} écartée(s)` : ""} pour l'item ${id}`);
      return { item: { id, title: item["o:title"], templateId, kind, template: form.label }, diagnostic: object.diagnostic, proposals, dropped,
        roleTerm: (config.ecospace?.shapes ?? []).find((s: any) => s.power)?.roleTerm ?? "dcterms:type", model: entry.model,
        cost: { tokens: summary.totalTokens, durationMs: Date.now() - started, energyWh: impact.energyWh, co2g: impact.co2g, apiCost: impact.apiCost, currency: impact.currency } };
    }),
  };
}
