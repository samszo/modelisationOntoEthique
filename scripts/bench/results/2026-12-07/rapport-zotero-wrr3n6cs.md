# Banc d'essai des modèles — ontoÉthique (zotero-wrr3n6cs, 2026-12-07)

Entrées : 8 document(s) de la collection Zotero WRR3N6CS, existences fixées pour l'évaluation des affects (celles de la passe de référence Albert), synthèse de l'ADA sur le modèle de l'exemple.
Référence : albert:openai/gpt-oss-120b.

| Modèle | Appels OK | Schéma OK | Existences | Recouvr. réf. | Recouvr. humain | Écart moy. réf. | Accord signe réf. | Écart moy. humain | Accord signe humain | Durée (s) | Tokens/s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| albert:openai/gpt-oss-120b | 9/9 | 9/9 | 12 | — | — | — | — | — | — | 151 | 141.0 |
| ollama:gpt-oss:120b | 9/9 | 9/9 | 1 | 0.15 | — | 24.8 | 0.85 | — | — | 350 | 54.3 |
| ollama:ministral-3:14b | 9/9 | 9/9 | 14 | 0.15 | — | 41.4 | 0.73 | — | — | 569 | 37.8 |
| ollama:qwen3.8:27b-mlx | 9/9 | 9/9 | 12 | 0.25 | — | 25.7 | 0.81 | — | — | 1171 | 45.4 |
| ollama:mistral-medium-3.5:128b-ctx64k | 9/9 | 9/9 | 12 | 0.42 | — | 34.3 | 0.69 | — | — | 3057 | 4.8 |
| ollama:qwen3.8-flash-next:125b-mlx | 9/9 | 9/9 | 12 | 0.42 | — | 20.3 | 0.91 | — | — | 1964 | 29.4 |

- Recouvrement : F1 de l'appariement des existences (mots du nom, de l'identifiant et de la description, seuil de Jaccard 0,2) ; indicatif, voir les listes ci-dessous.
- Écart moyen : écart absolu moyen des notes (-100..100) des quatre pouvoirs et des trois valeurs, par document et par existence ; accord de signe avec une zone neutre de ±10.
- Tokens/s : tokens de sortie (raisonnement compris) divisés par la durée totale des appels, traitement du prompt inclus.

## Existences identifiées

**albert:openai/gpt-oss-120b** : Bilel Benbouzid (humain) ; Manuel Boutet (humain) ; Den66 (humain) ; Apolline Jude (humain) ; ChatGPT (agent) ; The AI Scientist V2 (agent) ; LLM (large language model) (agent) ; Document D2 (environnement) ; Document D4 (environnement) ; Document D5 (environnement) ; Document D8 (environnement) ; Université Gustave‑Eiffel (environnement)

**ollama:gpt-oss:120b** : Bilel Benbouzid (humain)

**ollama:ministral-3:14b** : Bilel Benbouzid (humain) ; Den66 (humain) ; Huiying_XIA (humain) ; eugenieabrt (humain) ; luckysemiosis (humain) ; ChatGPT (agent) ; The AI Scientist V2 (agent) ; LLM (GPT-3.5, GPT-4) (agent) ; Consortium ETHICAA (agent) ; Observatoire de l'Éthique Publique (environnement) ; Appareil (Journal) (environnement) ; Université Gustave Eiffel (environnement) ; ICLR Workshop (environnement) ; Ardans (environnement)

**ollama:qwen3.8:27b-mlx** : Bilel Benbouzid (humain) ; Manuel Boutet (humain) ; Anne Alombert (humain) ; Den66 (humain) ; Eusai (humain) ; luckysemiosis (humain) ; Huiying_XIA (humain) ; nina.glushchenko (humain) ; TrucPham8399 (humain) ; LLM / ChatGPT (agent) ; The AI Scientist V2 (agent) ; Corpus éthique IA (environnement)

**ollama:mistral-medium-3.5:128b-ctx64k** : Ardans (environment) ; Institut Henri Fayol (environment) ; GREYC (environment) ; Livre blanc éthique IA (environment) ; Den66 (humain) ; Bilel Benbouzid (humain) ; The AI Scientist V2 (agent) ; Sakana (environment) ; Apolline Jude (humain) ; Manuel Boutet (humain) ; Observatoire de l’Éthique Publique (environment) ; luckysemiosis (humain)

**ollama:qwen3.8-flash-next:125b-mlx** : Den66 (humain) ; Bilel Benbouzid (humain) ; Anne Alombert (humain) ; Manuel Boutet (humain) ; luckysemiosis (humain) ; Elisabeth Pineau (humain) ; Apolline Jude (humain) ; TrucPham8399 (humain) ; Eusai (humain) ; The AI Scientist V2 (agent) ; Plateforme de curation collaborative (environnement) ; Observatoire de l'éthique publique (environnement)

## Erreurs

Aucune.

## Moteur Ollama

```
NAME            ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
gpt-oss:120b    714d86958b6e    64 GB    100% GPU     131072     llamacpp    4 minutes from now
```

```
NAME               ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
ministral-3:14b    4760c35aeb9d    45 GB    100% GPU     262144     llamacpp    4 minutes from now
```

```
NAME               ID              SIZE     PROCESSOR    CONTEXT    RUNNER    UNTIL              
qwen3.8:27b-mlx    5642e97495e1    34 GB    100% GPU     262144     mlx       4 minutes from now
```

```
NAME                              ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
mistral-medium-3.5:128b-ctx64k    c59dc83c773e    26 GB    100% GPU     65536      llamacpp    4 minutes from now
```

```
NAME                           ID              SIZE     PROCESSOR    CONTEXT    RUNNER    UNTIL              
qwen3.8-flash-next:125b-mlx    5fcb32f20cb4    81 GB    100% GPU     262144     mlx       4 minutes from now
```

Synthèses de l'ADA à évaluer à l'aveugle : ada_aveugle-zotero-wrr3n6cs.md (correspondance dans ada_cle-zotero-wrr3n6cs.json).
