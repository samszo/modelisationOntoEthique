// Assistant de la fenêtre de modification d'un item (EcoSpace, EcoNetwork) : analyse de l'item par l'agent au regard du
// modèle onto-éthique (POST /api/assist/item), diagnostic et propositions à cocher, application des propositions
// retenues (création des éléments à lier, puis POST /api/econetwork/item) ; le formulaire reste accessible à la main

const h = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children.flat()) if (c != null && c !== false) e.append(c);
  return e;
};
const CSS = `
.ia-diag { border-left: 3px solid var(--accent); background: var(--bg); padding: 8px 12px; border-radius: 0 6px 6px 0; margin: 8px 0 12px; white-space: pre-wrap; font-size: 14px; }
.ia-list { list-style: none; margin: 0; padding: 0; }
.ia-prop { display: grid; grid-template-columns: 22px 1fr; gap: 4px 8px; border-top: 1px solid var(--line); padding: 8px 2px; }
.ia-prop.off { opacity: .55; }
.ia-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.ia-act { font-size: 11.5px; border-radius: 10px; padding: 1px 8px; font-weight: 600; }
.ia-act.ajouter { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
.ia-act.remplacer { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); }
.ia-act.retirer { background: color-mix(in srgb, var(--err) 15%, transparent); color: var(--err); }
.ia-term { color: var(--muted); font-size: 12px; }
.ia-val { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 3px; font-size: 14px; }
.ia-val input { flex: 1 1 260px; font: inherit; padding: 3px 6px; border: 1px solid var(--line); border-radius: 4px; background: var(--panel); color: var(--ink); }
.ia-old { text-decoration: line-through; color: var(--muted); }
.ia-new-badge { font-size: 11.5px; border-radius: 10px; padding: 1px 7px; background: var(--bg); color: var(--muted); }
.ia-why { grid-column: 2; color: var(--muted); font-size: 13px; }
.ia-meta { color: var(--muted); font-size: 12.5px; }
`;
const ACTIONS = { ajouter: "Ajouter", remplacer: "Remplacer", retirer: "Retirer" };

// box : conteneur de la fenêtre ; deps : { api, toast, item, title, eco, templateForm, onSaved, busy? }
export async function openItemAssist(box, deps) {
  if (!document.getElementById("ia-css")) document.head.append(h("style", { id: "ia-css", textContent: CSS }));
  const manual = async () => {
    box.replaceChildren(h("div", { className: "toolbar" }, h("button", { type: "button", className: "btn small", textContent: "← Assistant", onclick: () => run() })), h("div"));
    try {
      const item = await deps.api(`/api/econetwork/item?id=${deps.item}`);
      await deps.templateForm(box.lastChild, { api: deps.api, toast: deps.toast, templateId: item.templateId, values: item.values, eco: deps.eco, near: deps.near, submitLabel: "Enregistrer dans Omeka S",
        onSubmit: async values => { await deps.api("/api/econetwork/item", { method: "POST", body: { id: deps.item, values } }); deps.toast("Élément enregistré"); deps.onSaved(); } });
    } catch (e) { box.lastChild.replaceChildren(h("p", { className: "ko", textContent: e.message })); }
  };
  let tick = null;
  async function run() {
    clearInterval(tick);
    const t0 = Date.now(), waiting = h("p", { className: "muted", textContent: `Analyse de « ${deps.title} » au regard du modèle onto-éthique…` });
    tick = setInterval(() => { waiting.textContent = `Analyse de « ${deps.title} » au regard du modèle onto-éthique… ${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
    box.replaceChildren(waiting, h("div", { className: "toolbar" }, h("button", { type: "button", className: "btn small", textContent: "Modifier à la main", onclick: () => { clearInterval(tick); manual(); } })));
    let r;
    try { r = await deps.api("/api/assist/item", { method: "POST", body: { item: deps.item, eco: deps.eco ?? "" } }); }
    catch (e) { clearInterval(tick); box.replaceChildren(h("p", { className: "ko", textContent: `Analyse impossible : ${e.message}` }), h("div", { className: "toolbar" }, h("button", { type: "button", className: "btn small", textContent: "Relancer", onclick: run }), h("button", { type: "button", className: "btn small", textContent: "Modifier à la main", onclick: manual }))); return; }
    finally { clearInterval(tick); }
    if (!box.isConnected || box.querySelector("form")) return; // l'utilisateur est passé au formulaire entre-temps
    render(r);
  }
  function render(r) {
    // ajouts cochés d'office ; remplacements et retraits à cocher explicitement
    const props = r.proposals.map(p => ({ ...p, keep: p.action === "ajouter" }));
    const rows = props.map(p => {
      const box2 = h("li", { className: `ia-prop${p.keep ? "" : " off"}` });
      const chk = h("input", { type: "checkbox", checked: p.keep, title: p.keep ? "Appliquer cette proposition" : "Cocher pour appliquer ce remplacement ou ce retrait" });
      chk.onchange = () => { p.keep = chk.checked; box2.classList.toggle("off", !p.keep); };
      // texte, nombre ou adresse : valeur modifiable avant application
      const editable = p.value && !p.value.id && p.action !== "retirer";
      const val = editable ? (() => { const i = h("input", { value: p.text }); i.oninput = () => { p.text = i.value; }; return i; })() : h("strong", { textContent: p.text });
      box2.append(chk, h("div", {},
        h("div", { className: "ia-head" }, h("span", { className: `ia-act ${p.action}`, textContent: ACTIONS[p.action] }), h("span", { textContent: p.label }), h("span", { className: "ia-term", textContent: p.term }),
          p.maillon ? h("span", { className: "ia-term", textContent: `· maillon ${p.maillon}` }) : null),
        h("div", { className: "ia-val" }, p.old && p.action !== "ajouter" ? h("span", { className: "ia-old", textContent: p.old }) : null, p.action === "remplacer" ? "→" : null,
          p.action !== "retirer" ? val : null, p.create ? h("span", { className: "ia-new-badge", textContent: `nouvel élément (${p.create.kind})` }) : p.value?.id ? h("span", { className: "ia-new-badge", textContent: `item ${p.value.id}` }) : null)),
        h("div", { className: "ia-why", textContent: p.justification }));
      return box2;
    });
    const apply = h("button", { type: "button", className: "btn primary", textContent: "Appliquer les propositions retenues", disabled: !props.length });
    apply.onclick = async () => {
      const chosen = props.filter(p => p.keep);
      if (!chosen.length) return deps.toast("Aucune proposition retenue");
      apply.disabled = true;
      try { const { n, placed } = await applyProposals(deps, chosen, r.roleTerm); deps.toast(`${n} modification(s) enregistrée(s) dans Omeka S${placed.length ? ` · ${placed.join(" · ")}` : ""}`); deps.onSaved(); }
      catch (e) { deps.toast("Erreur : " + e.message); apply.disabled = false; }
    };
    const c = r.cost ?? {};
    box.replaceChildren(...[
      h("p", { className: "ia-meta", textContent: `${r.item.kind} · modèle « ${r.item.template} » · analyse par ${r.model} en ${((c.durationMs ?? 0) / 1000).toFixed(1)} s, ${c.tokens ?? "?"} tokens${c.co2g != null ? `, ${Number(c.co2g).toFixed(3)} g CO₂e` : ""}` }),
      h("div", { className: "ia-diag", textContent: r.diagnostic }),
      props.length ? h("ul", { className: "ia-list" }, rows) : h("p", { className: "muted", textContent: "Aucune modification proposée : l'élément paraît cohérent avec le modèle." }),
      r.dropped?.length ? h("details", { className: "ia-meta" }, h("summary", { textContent: `${r.dropped.length} proposition(s) écartée(s) (hors du modèle de l'item)` }), h("ul", {}, r.dropped.map(d => h("li", { textContent: d })))) : null,
      h("div", { className: "toolbar", style: "margin-top:12px" }, apply,
        h("button", { type: "button", className: "btn", textContent: "Relancer l'analyse", onclick: run }),
        h("button", { type: "button", className: "btn", textContent: "Modifier à la main", onclick: manual }))].filter(Boolean));
  }
  run();
}

import { placeNew } from "/templateForm.js";

// propositions retenues → valeurs de l'item : éléments à créer d'abord (rattachés à l'écosystème), puis remplacements
// et retraits sur les valeurs actuelles (index de la valeur visée), ajouts à la fin ; maillon d'un pouvoir en annotation
async function applyProposals(deps, chosen, roleTerm) {
  const item = await deps.api(`/api/econetwork/item?id=${deps.item}`), values = structuredClone(item.values ?? {});
  const edits = new Map(), created = [];
  for (const p of chosen) {
    let v = p.value ? structuredClone(p.value) : null;
    if (p.create) {
      const r = await deps.api("/api/ontoethique/form/item", { method: "POST", body: { template: p.create.templateId, values: { "dcterms:title": [{ type: "literal", value: p.create.title }] }, ...(deps.eco ? { eco: deps.eco } : {}) } });
      v = { type: "resource:item", id: r.id, label: r.title };
      if (r.created) created.push({ id: r.id, key: p.create.kind, title: r.title });
    }
    if (v && !v.id) { if (v.uri != null) v.uri = p.text.trim(); else v.value = p.text.trim(); if (!(v.uri ?? v.value)) continue; }
    if (v && p.maillon && roleTerm) v.annotation = { ...(v.annotation ?? {}), [roleTerm]: [{ type: "literal", value: p.maillon }] };
    const list = edits.get(p.term) ?? { set: new Map(), add: [] };
    if (p.action === "ajouter") list.add.push(v);
    else list.set.set(p.index, p.action === "retirer" ? null : v);
    edits.set(p.term, list);
  }
  for (const [term, { set, add }] of edits) {
    const cur = values[term] ?? [];
    // une valeur remplacée garde l'annotation de l'ancienne (temporalité, maillon) si la nouvelle n'en a pas
    const next = cur.map((v, i) => set.has(i) ? (set.get(i) && !set.get(i).annotation && v.annotation ? { ...set.get(i), annotation: v.annotation } : set.get(i)) : v).filter(Boolean);
    values[term] = [...next, ...add.filter(Boolean)];
  }
  // seulement les propriétés du modèle de l'item (les autres et celles gérées ailleurs sont conservées par le serveur)
  const form = await deps.api(`/api/ontoethique/form?template=${item.templateId}`), managed = new Set(form.managed ?? []);
  const own = Object.fromEntries(form.fields.filter(f => !managed.has(f.term)).map(f => [f.term, values[f.term] ?? []]));
  await deps.api("/api/econetwork/item", { method: "POST", body: { id: deps.item, values: own } });
  // éléments créés rendus visibles dans l'espace (après l'enregistrement : leurs liens sont alors connus)
  const placed = [];
  for (const c of created) { const t = await placeNew(deps.api, { eco: deps.eco, id: c.id, key: c.key, near: deps.near }); if (t) placed.push(`« ${c.title} » ${t}`); }
  return { n: chosen.length, placed };
}
