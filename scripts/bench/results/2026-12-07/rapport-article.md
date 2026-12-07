# Banc d'essai des modèles — ontoÉthique (article, 2026-12-07)

Entrées : 3 document(s) rédigés à partir de l'exemple de l'article (scripts/bench/inputs.ts), existences fixées pour l'évaluation des affects (celles de l'exemple), synthèse de l'ADA sur le modèle de l'exemple.
Référence : albert:openai/gpt-oss-120b ; notes humaines de l'exemple de l'article.

| Modèle | Appels OK | Schéma OK | Existences | Recouvr. réf. | Recouvr. humain | Écart moy. réf. | Accord signe réf. | Écart moy. humain | Accord signe humain | Durée (s) | Tokens/s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| albert:openai/gpt-oss-120b | 5/5 | 4/4 | 12 | — | 0.27 | — | — | 45.3 | 0.65 | 68 | 144.4 |
| ollama:gpt-oss:120b | 5/5 | 4/4 | 12 | 0.83 | 0.27 | 26.8 | 0.71 | 45.6 | 0.62 | 136 | 66.3 |
| ollama:ministral-3:14b | 5/5 | 4/4 | 12 | 0.25 | 0.13 | 17.1 | 0.93 | 32.9 | 0.86 | 213 | 45.9 |
| ollama:qwen3.8:27b-mlx | 5/5 | 4/4 | 9 | 0.38 | 0.17 | 13.7 | 1.00 | 31.9 | 0.77 | 419 | 52.7 |
| ollama:mistral-medium-3.5:128b-ctx64k | 5/5 | 4/4 | 12 | 0.50 | 0.13 | 37.3 | 0.83 | 30.1 | 0.82 | 838 | 6.8 |
| ollama:qwen3.8-flash-next:125b-mlx | 5/5 | 4/4 | 11 | 0.61 | 0.14 | 20.2 | 0.83 | 39.1 | 0.70 | 1490 | 13.0 |

- Recouvrement : F1 de l'appariement des existences (mots du nom, de l'identifiant et de la description, seuil de Jaccard 0,2) ; indicatif, voir les listes ci-dessous.
- Écart moyen : écart absolu moyen des notes (-100..100) des quatre pouvoirs et des trois valeurs, par document et par existence ; accord de signe avec une zone neutre de ±10.
- Tokens/s : tokens de sortie (raisonnement compris) divisés par la durée totale des appels, traitement du prompt inclus.

## Existences identifiées

**albert:openai/gpt-oss-120b** : Chercheur (humain) ; Traitement de texte (environnement) ; Clavier d’ordinateur (environnement) ; Notes de lecture (environnement) ; Grille de lecture (environnement) ; Versions de l’article (environnement) ; Communauté de recherche (environnement) ; Interface de dialogue IA (environnement) ; Modèle de langage connexionniste (agent) ; Serveur d’inférence (agent) ; Corpus d’entraînement (environnement) ; « Le tournant ontologique dans les humanités numériques » (environnement)

**ollama:gpt-oss:120b** : chercheur (humain) ; modèle de langage (agent) ; serveur d'inférence (environnement) ; interface de dialogue (environnement) ; traitement de texte (environnement) ; clavier d'ordinateur (environnement) ; notes de lecture (environnement) ; grille de lecture (environnement) ; article « Le tournant ontologique… » (environnement) ; communauté de recherche (environnement) ; prompt (environnement) ; texte généré (environnement)

**ollama:ministral-3:14b** : Actant humain (humain) ; Agent numérique (agent) ; Environnement documentaire (environnement) ; Environnement documentaire (environnement) ; Environnement documentaire (environnement) ; Actant conceptuel (environnement) ; Agent numérique (agent) ; Actant social (humain) ; Environnement documentaire (environnement) ; Outil conceptuel (environnement) ; Environnement documentaire (environnement) ; Processus temporel (environnement)

**ollama:qwen3.8:27b-mlx** : S. Szonychy (chercheur) (humain) ; Grand modèle connexionniste (agent) ; Traitement de texte (scénario A) (environnement) ; Notes de lecture (environnement) ; Grille de lecture (environnement) ; Interface de dialogue (scénario B) (environnement) ; Corpus d'entraînement du LLM (environnement) ; Communauté de recherche (environnement) ; « Le tournant ontologique dans les humanités numériques » (environnement)

**ollama:mistral-medium-3.5:128b-ctx64k** : Chercheur (humain) ; Texte manuel (scénario A) (environnement) ; Notes de lecture (environnement) ; Grille de lecture (environnement) ; Interface de dialogue (scénario B) (environnement) ; Texte généré (scénario B) (environnement) ; Grand modèle de langage (agent) ; Prompt (environnement) ; Corpus d'entraînement (environnement) ; Communauté de recherche (humain) ; Saut analogique (symbiose-symbole) (environnement) ; Variantes du texte (scénario B) (environnement)

**ollama:qwen3.8-flash-next:125b-mlx** : Le chercheur rédacteur (humain) ; Le modèle connexionniste (agent) ; L'article de recherche (environnement) ; Les notes de lecture (environnement) ; La grille de lecture (environnement) ; Le traitement de texte (agent) ; L'interface de dialogue (environnement) ; Le corpus d'entraînement (environnement) ; La communauté de recherche (humain) ; Le serveur d'inférence (agent) ; Les variantes générées (environnement)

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
qwen3.8:27b-mlx    5642e97495e1    22 GB    100% GPU     262144     mlx       4 minutes from now
```

```
NAME                              ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
mistral-medium-3.5:128b-ctx64k    c59dc83c773e    26 GB    100% GPU     65536      llamacpp    4 minutes from now
```

```
NAME    ID    SIZE    PROCESSOR    CONTEXT    RUNNER    UNTIL
```

Synthèses de l'ADA à évaluer à l'aveugle : ada_aveugle-article.md (correspondance dans ada_cle-article.json).
