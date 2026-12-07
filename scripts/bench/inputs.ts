// Entrées du banc d'essai : traces rédigées à partir de l'exemple de l'article (scénarios A et B, sans les notes),
// collection Zotero facultative ; mises en cache pour que chaque modèle reçoive exactement les mêmes entrées
import fs from "fs";
import path from "path";
import type { ZoteroArticle } from "../../src/tools/fetchZoteroData";

export const CACHE_DIR = path.resolve(__dirname, "cache");
// dossier des pièces jointes de Zotero sur ce poste (préférences Zotero → Avancé → Fichiers et dossiers)
const ZOTERO_STORAGE = process.env.ZOTERO_STORAGE_DIR || path.join(process.env.HOME ?? "", "Zotero", "storage");

const doc = (key: string, title: string, text: string, tags: string[] = []): ZoteroArticle => ({
  zoteroKey: key, parentKey: null, title, format: "text/plain", text, annotations: [], tags, images: [], accessed: null, collectionKeys: [],
});

// traces narratives des scénarios de l'article : les justifications et les maillons y figurent, jamais les scores,
// de sorte que les notes humaines de l'exemple servent de référence indépendante
export const articleDocuments = (): ZoteroArticle[] => [
  doc("BENCH-A", "Journal de rédaction — scénario A (rédaction manuelle)",
    `Le chercheur rédige seul un texte de recherche sur le tournant ontologique dans les humanités numériques. Il travaille au clavier d'ordinateur, dans un traitement de texte, à partir de ses notes de lecture.
Il relit attentivement ses notes et les filtre au moyen d'une grille de lecture qui fait ressortir les concepts du corpus ; la lecture est lente mais chaque passage retenu l'est pour une raison.
Il construit son argumentation pas à pas : il formule une hypothèse, la confronte aux citations, vérifie chaque référence avant de l'intégrer. Les versions successives du texte gardent la trace de ces vérifications.
À un moment, un rapprochement inattendu lui vient entre la notion biologique de symbiose et celle de symbole : ce saut analogique réorganise tout le plan de l'article.
L'écriture avance lentement ; le texte de l'article est le résultat de plusieurs semaines de travail, discuté ensuite avec la communauté de recherche.`, ["rédaction", "scénario A"]),
  doc("BENCH-B1", "Journal de rédaction — scénario B (rédaction assistée, côté chercheur)",
    `Le même chercheur décide de déléguer la rédaction à un grand modèle de langage. Il ouvre une interface de dialogue et prescrit le sujet en quelques lignes.
Le texte généré arrive en quelques secondes. Il le parcourt rapidement : peu d'idées nouvelles, surtout des idées reçues bien tournées. Il ne vérifie presque rien et accepte les enchaînements proposés.
Les formules sont lisses, interchangeables ; il a le sentiment de lire des formules toutes faites qui ne lui évoquent rien. Il ne retrouve pas le rapprochement entre symbiose et symbole qui l'avait marqué dans le scénario A.
En revanche, la production est considérable : il obtient en une heure ce qui lui aurait demandé des semaines, et peut générer des variantes à volonté.`, ["rédaction", "scénario B"]),
  doc("BENCH-B2", "Journal technique — scénario B (le modèle de langage)",
    `Le modèle de langage utilisé dans le scénario B est un réseau connexionniste pur, sans ancrage ontologique. Il reçoit un prompt dans sa fenêtre de contexte et produit, token après token, la suite la plus probable.
Il capte massivement les motifs statistiques de son corpus d'entraînement et en restitue les régularités ; son raisonnement est syntaxique : il enchaîne des formes plausibles sans les rapporter à une expérience.
Il ne ressent rien et ne fait aucun saut d'une essence à une autre : il ne résonne pas. Le serveur d'inférence génère pourtant une masse de texte en très peu de temps, réponse après réponse.`, ["modèle de langage", "scénario B"]),
];

// documents d'une collection Zotero, lus une seule fois puis mis en cache, au plus `max` (une pièce jointe par notice,
// PDF de préférence) ; fichier lu dans le dossier Zotero local, sinon le stockage en ligne, sinon le texte déjà extrait
// par l'application dans Omeka S.
// Lecture seule : contrairement à l'outil fetchZoteroData, rien n'est écrit dans Omeka S
export async function zoteroDocuments(collection: string, max: number, group = process.env.ZOTERO_GROUP_ID): Promise<ZoteroArticle[]> {
  const file = path.join(CACHE_DIR, `zotero-${collection.replace(/[^\w-]/g, "_")}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf-8"));
  const { Zotero, tagNames } = await import("../../src/lib/zotero/zotero");
  const { extractAttachment } = await import("../../src/lib/extraction/attachmentExtract");
  const { getOmk } = await import("../../src/lib/omeka/omk");
  const { loadAnnotations } = await import("../../src/lib/omeka/oaAnnotations");
  let omk: any = null;
  // texte et annotations d'un document déjà enregistré dans Omeka S (dcterms:identifier = clé Zotero)
  const fromOmeka = async (key: string) => {
    omk ??= await getOmk();
    const item = (await omk.searchItemsByProp("dcterms:identifier", key))?.[0];
    if (!item) return null;
    return { text: String(item["dcterms:description"]?.[0]?.["@value"] ?? ""), annotations: await loadAnnotations(omk, item["o:id"]).catch(() => []) };
  };
  const zotero = new Zotero(process.env.ZOTERO_USER_ID ?? "", process.env.ZOTERO_API_KEY ?? "", group || undefined);
  const items = await zotero.collectionItems(collection);
  const byKey = new Map(items.map((it: any) => [it.key, it]));
  const attachments = items.filter((it: any) => it.data.itemType === "attachment" && it.data.linkMode !== "linked_url")
    .sort((a: any, b: any) => Number(b.data.contentType === "application/pdf") - Number(a.data.contentType === "application/pdf"));
  const seen = new Set<string>();
  const articles: ZoteroArticle[] = [];
  for (const att of attachments) {
    if (articles.length >= max) break;
    const parentKey: string | null = att.data.parentItem ?? null;
    if (seen.has(parentKey ?? att.key)) continue;
    seen.add(parentKey ?? att.key);
    const parent: any = parentKey ? byKey.get(parentKey) ?? (await zotero.item(parentKey).catch(() => null)) : null;
    try {
      let extracted: { text: string; annotations: any[] } | null = null, source = "ZOTERO";
      // 1. dossier Zotero local du Mac (lecture seule), 2. stockage Zotero en ligne, 3. texte déjà extrait dans Omeka S
      const local = path.join(ZOTERO_STORAGE, att.key, att.data.filename || "");
      try {
        const buffer = att.data.filename && fs.existsSync(local) ? fs.readFileSync(local) : await zotero.file(att.key);
        source = fs.existsSync(local) ? "ZOTERO LOCAL" : "ZOTERO";
        const x = await extractAttachment(buffer, att.data.contentType || "", att.data.filename || att.key);
        extracted = { text: x.text, annotations: await zotero.annotations(att.key).catch(() => []) };
      } catch {
        extracted = await fromOmeka(att.key);
        source = "OMEKA";
      }
      if (!extracted) { console.warn(`⚠️ ${att.key} : fichier absent de Zotero et document absent d'Omeka S`); continue; }
      const { text, annotations } = extracted;
      if (!text.trim() && !annotations.length) continue;
      console.log(`📥 [${source}] ${parent?.data?.title || att.data.title} : ${text.length} caractères, ${annotations.length} annotation(s)`);
      articles.push({
        zoteroKey: att.key, parentKey, title: parent?.data?.title || att.data.title, format: att.data.contentType || "",
        text: text.slice(0, 20000), annotations, tags: [...new Set([...tagNames(parent?.data), ...tagNames(att.data)])],
        images: [], accessed: null, collectionKeys: [collection],
      });
    } catch (e) {
      console.warn(`⚠️ [ZOTERO] ${att.key} illisible :`, (e as Error).message);
    }
  }
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(articles, null, 2));
  return articles;
}
