// Assistant de modification d'un item : schéma des propositions de item-assist-agent, mise en forme de la demande
// (item, propriétés de son modèle, contexte de l'écosystème) et conversion des propositions en valeurs de formulaire
import { z } from "zod";
import type { FormDataType, FormField, FormValue, TemplateForm } from "../omeka/templateForm";

const KINDS = ["actant", "personne", "agent", "physique", "concept", "crible", "pouvoir", "pulsation", "raison"] as const;
export const ItemAssistSchema = z.object({
  diagnostic: z.string().describe("2 à 5 phrases : ce que l'élément modélise, sa cohérence avec le modèle onto-éthique, ce qui manque"),
  propositions: z.array(z.object({
    propriete: z.string().describe("terme exact d'une propriété du modèle (ex. jdc:hasConcept)"),
    action: z.enum(["ajouter", "remplacer", "retirer"]),
    valeur: z.string().nullable().describe("nouvelle valeur : texte, nombre, ou titre d'un élément à lier ; null pour retirer"),
    ancienne: z.string().nullable().describe("valeur actuelle visée par remplacer ou retirer (texte ou titre), sinon null"),
    type_element: z.enum(KINDS).nullable().describe("pour un élément lié : son type (dimension), sinon null"),
    maillon: z.string().nullable().describe("pour un pouvoir : nom du maillon de la séquence concerné (ex. concept source), sinon null"),
    justification: z.string().describe("une phrase qui cite la notion du modèle mobilisée"),
  })),
});
export type ItemAssist = z.infer<typeof ItemAssistSchema>;

export const fold = (x: unknown) => String(x ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[«»"“”]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export interface Member { id: number; title: string; templateId: number | null; kind: string }

// texte d'une valeur de l'item (lien : titre affiché et identifiant)
const valueText = (v: any) => v.value_resource_id ? `${v.display_title ?? `item ${v.value_resource_id}`} [item ${v.value_resource_id}]` : v["@id"] && !v["@value"] ? `${v["o:label"] || ""} <${v["@id"]}>` : String(v["@value"] ?? "");
const annText = (v: any) => v["@annotation"] ? ` (annotation : ${Object.entries(v["@annotation"]).map(([k, xs]) => `${k} = ${(xs as any[]).map(valueText).join(", ")}`).join(" ; ")})` : "";

// élément : type, titre et valeurs de chaque propriété du modèle (sauf celles gérées ailleurs)
export function describeItem(item: any, form: TemplateForm, kind: string, managed: Set<string>) {
  const lines = [`type : ${kind} (modèle « ${form.label} »)`, `titre : ${item["o:title"] ?? "—"}`];
  for (const f of form.fields) {
    if (managed.has(f.term)) continue;
    const vs: any[] = item[f.term] ?? [];
    lines.push(`- ${f.term} (${f.label}) : ${vs.length ? vs.map(v => valueText(v) + annText(v)).join(" | ") : "(vide)"}`);
  }
  return lines.join("\n");
}
// templates qu'un champ d'item lié accepte (resource_query), sinon aucun filtre
export const targetIds = (d: FormDataType) => [...new URLSearchParams(d.query ?? "").entries()].filter(([k]) => /^resource_template_id(\[\d*\])?$/.test(k)).flatMap(([, v]) => v.split(",")).map(Number).filter(Boolean);
// propriétés modifiables du modèle : types de valeur, valeurs possibles des listes, types d'éléments liables
export function describeFields(form: TemplateForm, managed: Set<string>, templates: { templateId: number; key: string }[], maxOptions = 40) {
  return form.fields.filter(f => !managed.has(f.term)).map(f => {
    const types = f.dataTypes.map(d => {
      if (d.kind === "item") {
        if (d.options?.length) return `élément parmi : ${d.options.slice(0, maxOptions).map(o => o.title).join(" | ")}${d.options.length > maxOptions ? " | …" : ""}`;
        const ids = targetIds(d), keys = ids.map(id => templates.find(t => t.templateId === id)?.key ?? `template ${id}`);
        return `élément lié${keys.length ? ` (${keys.join(", ")})` : ""}`;
      }
      if (d.options?.length) return `${d.kind === "uri" ? "adresse" : "texte"} parmi : ${d.options.slice(0, maxOptions).map(o => o.title).join(" | ")}`;
      return d.kind === "numeric" ? (d.type === "numeric:timestamp" ? "date AAAA-MM-JJ" : "nombre") : d.kind === "uri" ? "adresse web" : "texte";
    });
    return `- ${f.term} (${f.label}${f.required ? ", obligatoire" : ""}${f.maxValues ? `, au plus ${f.maxValues} valeur(s)` : ""}) : ${[...new Set(types)].join(" ou ")}`;
  }).join("\n");
}
// contexte : éléments de l'écosystème par type (max par type) et items qui désignent l'élément
export function describeContext(members: Member[], referrers: { title: string; kind: string; terms: string[] }[], max = 40) {
  const byKind = new Map<string, string[]>();
  for (const m of members) byKind.set(m.kind, [...(byKind.get(m.kind) ?? []), m.title]);
  const eco = [...byKind].map(([k, ts]) => `${k} : ${ts.slice(0, max).join(" | ")}${ts.length > max ? ` | … (${ts.length})` : ""}`).join("\n");
  const refs = referrers.map(r => `- ${r.kind} « ${r.title} » le désigne par ${r.terms.join(", ")}`).join("\n");
  return `Éléments de l'écosystème :\n${eco || "(aucun écosystème fourni)"}\n\nItems qui désignent cet élément :\n${refs || "(aucun)"}`;
}

// proposition prête pour la page : valeur au format du formulaire (ou élément à créer), valeur actuelle visée (index)
export interface Proposal {
  n: number; term: string; label: string; action: "ajouter" | "remplacer" | "retirer"; text: string; old: string | null; index: number | null;
  value: FormValue | null; create: { title: string; templateId: number; kind: string } | null; maillon: string | null; justification: string;
}
// steps : maillons des pouvoirs (nom, propriété) quand l'item est un pouvoir, sinon vide (pas de maillon)
export function resolveProposals(a: ItemAssist, item: any, form: TemplateForm, managed: Set<string>, members: Member[],
  templates: { templateId: number; key: string }[], steps: { name: string; term: string }[] = [],
  guard: { powerNames?: string[]; typeTerm?: string; ecoTerm?: string } = {}): { proposals: Proposal[]; dropped: string[] } {
  // noms des types de pouvoir (vocabulaire des types) : pas des éléments à lier ailleurs que dans le type d'un pouvoir
  const powerNames = new Set((guard.powerNames ?? []).map(fold));
  const out: Proposal[] = [], dropped: string[] = [];
  a.propositions.forEach((p, n) => {
    // maillon : seulement un maillon de la séquence porté par cette propriété
    const maillon = p.maillon && steps.some(s => fold(s.name) === fold(p.maillon) && s.term === p.propriete.trim()) ? steps.find(s => fold(s.name) === fold(p.maillon))!.name : null;
    const f: FormField | undefined = form.fields.find(x => x.term === p.propriete.trim());
    if (!f || managed.has(f.term)) { dropped.push(`${p.propriete} : propriété hors du modèle`); return; }
    // rattachement à l'écosystème : géré par l'application (ajout, retrait de l'écosystème)
    if (f.term === guard.ecoTerm && p.action !== "ajouter") { dropped.push(`${f.term} : le rattachement à l'écosystème ne se retire pas ici`); return; }
    const cur: any[] = item[f.term] ?? [];
    // valeur actuelle visée : même texte ou même titre, sinon la seule valeur
    const target = p.action === "ajouter" ? null : p.ancienne ?? (p.action === "retirer" ? p.valeur : null);
    let index: number | null = null;
    if (p.action !== "ajouter") {
      index = cur.findIndex(v => fold(v.display_title ?? v["@value"] ?? v["o:label"]) === fold(target));
      if (index < 0) index = cur.length === 1 ? 0 : -1;
      if (index < 0) { dropped.push(`${f.term} : valeur à ${p.action} introuvable (« ${target ?? ""} »)`); return; }
    }
    const base = { n, term: f.term, label: f.label, action: p.action, old: index != null ? valueText(cur[index]) : null, index, maillon, justification: p.justification };
    if (p.action === "retirer") { out.push({ ...base, text: base.old ?? "", value: null, create: null }); return; }
    const self = Number(item["o:id"]), push = (x: Proposal) => {
      if (x.value?.id === self) dropped.push(`${f.term} : lien de l'élément vers lui-même`);
      else if (f.term !== guard.typeTerm && powerNames.has(fold(x.text))) dropped.push(`${f.term} : « ${x.text} » est un type de pouvoir, pas un élément`);
      else out.push(x);
    };
    const text = String(p.valeur ?? "").trim();
    if (!text) { dropped.push(`${f.term} : valeur vide`); return; }
    // adresse web : l'agent ne peut pas la vérifier (seulement à saisir à la main)
    if (/^(https?:|www\.)/i.test(text)) { dropped.push(`${f.term} : adresse non vérifiable (${text})`); return; }
    // élément lié : option du vocabulaire, élément de l'écosystème du bon type, ou élément à créer ; une propriété qui
    // accepte aussi un texte (titre, description…) reçoit un texte, sauf si la valeur désigne un élément existant
    const itemType = f.dataTypes.find(d => d.kind === "item");
    const textOk = f.dataTypes.some(d => d.kind === "literal" || d.kind === "numeric") || f.term === form.titleTerm;
    const known = itemType && (f.dataTypes.some(d => d.options?.some(o => fold(o.title) === fold(text))) || members.some(m => fold(m.title) === fold(text)));
    if (itemType && (!textOk || (known && f.term !== form.titleTerm && f.term !== "dcterms:description"))) {
      for (const d of f.dataTypes.filter(x => x.kind === "item")) {
        const opt = d.options?.find(o => fold(o.title) === fold(text));
        if (opt) { push({ ...base, text: opt.title, value: { type: d.type, id: opt.id, label: opt.title }, create: null }); return; }
      }
      const open = f.dataTypes.filter(d => d.kind === "item" && !d.options?.length);
      const ids = open.flatMap(targetIds), allowed = (m: Member) => !ids.length || (m.templateId != null && ids.includes(m.templateId));
      const m = members.find(x => fold(x.title) === fold(text) && allowed(x) && (!p.type_element || x.kind === p.type_element)) ?? members.find(x => fold(x.title) === fold(text) && allowed(x));
      const dt = open[0] ?? itemType;
      if (m) { push({ ...base, text: m.title, value: { type: dt.type.startsWith("customvocab") ? "resource:item" : dt.type, id: m.id, label: m.title }, create: null }); return; }
      if (!open.length) { dropped.push(`${f.term} : « ${text} » absent de la liste du modèle`); return; }
      const tpl = templates.find(t => t.key === p.type_element && (!ids.length || ids.includes(t.templateId))) ?? templates.find(t => ids.includes(t.templateId));
      if (!tpl) { dropped.push(`${f.term} : type de l'élément « ${text} » à créer inconnu`); return; }
      out.push({ ...base, text, value: null, create: { title: text, templateId: tpl.templateId, kind: tpl.key } });
      return;
    }
    const num = f.dataTypes.find(d => d.kind === "numeric"), lit = f.dataTypes.find(d => d.kind === "literal") ?? f.dataTypes.find(d => d.kind === "uri");
    if (num && (!lit || /^-?\d+([.,]\d+)?$/.test(text) || num.type === "numeric:timestamp" && /^-?\d{1,4}(-\d{2}){0,2}$/.test(text))) { out.push({ ...base, text, value: { type: num.type, value: text.replace(",", ".") }, create: null }); return; }
    // adresse web : l'agent ne peut pas la vérifier
    if (lit?.kind === "uri") { dropped.push(`${f.term} : adresse non vérifiable (${text})`); return; }
    if (lit) { out.push({ ...base, text, value: { type: lit.type, value: text }, create: null }); return; }
    dropped.push(`${f.term} : type de valeur non pris en charge`);
  });
  return { proposals: out, dropped };
}
