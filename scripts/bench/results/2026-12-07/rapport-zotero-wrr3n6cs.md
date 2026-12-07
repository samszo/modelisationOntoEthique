# Banc d'essai des modèles — ontoÉthique (zotero-wrr3n6cs, 2026-12-07)

Entrées : 8 document(s) de la collection Zotero WRR3N6CS, existences fixées pour l'évaluation des affects (celles de la passe de référence Albert), synthèse de l'ADA sur le modèle de l'exemple.
Référence : albert:openai/gpt-oss-120b.

| Modèle | Appels OK | Schéma OK | Existences | Recouvr. réf. | Recouvr. humain | Écart moy. réf. | Accord signe réf. | Écart moy. humain | Accord signe humain | Durée (s) | Tokens/s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| albert:openai/gpt-oss-120b | 9/9 | 9/9 | 12 | — | — | — | — | — | — | 151 | 141.0 |
| ollama:gpt-oss:120b | 9/9 | 9/9 | 1 | 0.15 | — | 24.8 | 0.85 | — | — | 350 | 54.3 |

- Recouvrement : F1 de l'appariement des existences (mots du nom, de l'identifiant et de la description, seuil de Jaccard 0,2) ; indicatif, voir les listes ci-dessous.
- Écart moyen : écart absolu moyen des notes (-100..100) des quatre pouvoirs et des trois valeurs, par document et par existence ; accord de signe avec une zone neutre de ±10.
- Tokens/s : tokens de sortie (raisonnement compris) divisés par la durée totale des appels, traitement du prompt inclus.

## Existences identifiées

**albert:openai/gpt-oss-120b** : Bilel Benbouzid (humain) ; Manuel Boutet (humain) ; Den66 (humain) ; Apolline Jude (humain) ; ChatGPT (agent) ; The AI Scientist V2 (agent) ; LLM (large language model) (agent) ; Document D2 (environnement) ; Document D4 (environnement) ; Document D5 (environnement) ; Document D8 (environnement) ; Université Gustave‑Eiffel (environnement)

**ollama:gpt-oss:120b** : Bilel Benbouzid (humain)

## Erreurs

Aucune.

## Moteur Ollama

```
NAME            ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
gpt-oss:120b    714d86958b6e    64 GB    100% GPU     131072     llamacpp    4 minutes from now
```

Synthèses de l'ADA à évaluer à l'aveugle : ada_aveugle-zotero-wrr3n6cs.md (correspondance dans ada_cle-zotero-wrr3n6cs.json).
