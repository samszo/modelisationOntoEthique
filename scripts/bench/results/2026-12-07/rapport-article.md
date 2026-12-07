# Banc d'essai des modèles — ontoÉthique (article, 2026-12-07)

Entrées : 3 document(s) rédigés à partir de l'exemple de l'article (scripts/bench/inputs.ts), existences fixées pour l'évaluation des affects (celles de l'exemple), synthèse de l'ADA sur le modèle de l'exemple.
Référence : albert:openai/gpt-oss-120b ; notes humaines de l'exemple de l'article.

| Modèle | Appels OK | Schéma OK | Existences | Recouvr. réf. | Recouvr. humain | Écart moy. réf. | Accord signe réf. | Écart moy. humain | Accord signe humain | Durée (s) | Tokens/s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| albert:openai/gpt-oss-120b | 5/5 | 4/4 | 12 | — | 0.27 | — | — | 45.3 | 0.65 | 68 | 144.4 |
| ollama:ministral-3:14b | 5/5 | 4/4 | 12 | 0.25 | 0.13 | 17.1 | 0.93 | 32.9 | 0.86 | 213 | 45.9 |

- Recouvrement : F1 de l'appariement des existences (mots du nom, de l'identifiant et de la description, seuil de Jaccard 0,2) ; indicatif, voir les listes ci-dessous.
- Écart moyen : écart absolu moyen des notes (-100..100) des quatre pouvoirs et des trois valeurs, par document et par existence ; accord de signe avec une zone neutre de ±10.
- Tokens/s : tokens de sortie (raisonnement compris) divisés par la durée totale des appels, traitement du prompt inclus.

## Existences identifiées

**albert:openai/gpt-oss-120b** : Chercheur (humain) ; Traitement de texte (environnement) ; Clavier d’ordinateur (environnement) ; Notes de lecture (environnement) ; Grille de lecture (environnement) ; Versions de l’article (environnement) ; Communauté de recherche (environnement) ; Interface de dialogue IA (environnement) ; Modèle de langage connexionniste (agent) ; Serveur d’inférence (agent) ; Corpus d’entraînement (environnement) ; « Le tournant ontologique dans les humanités numériques » (environnement)

**ollama:ministral-3:14b** : Actant humain (humain) ; Agent numérique (agent) ; Environnement documentaire (environnement) ; Environnement documentaire (environnement) ; Environnement documentaire (environnement) ; Actant conceptuel (environnement) ; Agent numérique (agent) ; Actant social (humain) ; Environnement documentaire (environnement) ; Outil conceptuel (environnement) ; Environnement documentaire (environnement) ; Processus temporel (environnement)

## Erreurs

Aucune.

## Moteur Ollama

```
NAME               ID              SIZE     PROCESSOR    CONTEXT    RUNNER      UNTIL              
ministral-3:14b    4760c35aeb9d    45 GB    100% GPU     262144     llamacpp    4 minutes from now
```

Synthèses de l'ADA à évaluer à l'aveugle : ada_aveugle-article.md (correspondance dans ada_cle-article.json).
