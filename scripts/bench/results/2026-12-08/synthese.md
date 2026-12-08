# Synthèse du banc d'essai — modèles locaux pour ontoÉthique (7-8 décembre 2026)

Mac Studio M2 Ultra 192 Go, Ollama 0.40.19. Agents de l'application utilisés tels quels (instructions par défaut) ; seuls le fournisseur, le modèle et, pour les tirages, la température (0,2) changent. Branche locale `bench-llm-local`.

## 1. Exemple de l'article (3 traces, une passe, température par défaut)

Référence indépendante : notes humaines de l'exemple de l'article (quatre pouvoirs et trois valeurs).

| Modèle | Moteur | Écart moy. humain | Accord de signe humain | Écart moy. Albert | Durée (s) | tok/s |
|---|---|---|---|---|---|---|
| Albert gpt-oss-120b | API | 45,3 | 0,65 | — | 68 | 144 |
| gpt-oss:120b | llama.cpp | 45,6 | 0,62 | 26,8 | 136 | 66 |
| ministral-3:14b | llama.cpp | 32,9 | **0,86** | 17,1 | 213 | 46 |
| qwen3.8:27b-mlx | **MLX** | 31,9 | 0,77 | 13,7 | 419 | 53 |
| mistral-medium-3.5:128b (ctx 64k) | llama.cpp | **30,1** | 0,82 | 37,3 | 838 | 7 |
| qwen3.8-flash-next:125b-mlx | **MLX** | 39,1 | 0,70 | 20,2 | 1490 | 13 |

Détail : `rapport-article.md` (2026-12-07). Synthèses de l'ADA des 6 modèles à noter à l'aveugle : `../2026-12-07/ada_aveugle-article.md` (correspondance : `ada_cle-article.json`, à ouvrir après).

## 2. Collection p_ia (8 documents réels), 3 tirages à température 0,2

Pas de notes humaines : référence = moyenne des tirages Albert (pour Albert, moyenne des deux autres tirages = sa propre variabilité). Existences évaluées fixées (celles de la passe Albert).

| Modèle | Existences par tirage | Écart moy. Albert | Accord de signe | JSON conforme | Échecs | Durée / tirage | tok/s |
|---|---|---|---|---|---|---|---|
| Albert gpt-oss-120b | 13, 12, 12 | 10,6 ± 1,9 | 0,91 ± 0,03 | 27/27 | 0 | 112 s | 193 |
| gpt-oss:120b | 12, 12, **1** | 17,4 ± 6,0 | 0,91 ± 0,06 | 27/27 | 0 | 325 s | 67 |
| ministral-3:14b | 13, 13, 13 | 41,6 ± 3,7 | 0,74 ± 0,00 | 27/27 | 0 | 581 s | 41 |
| qwen3.8:27b-mlx | 12, 12, 12 | 23,0 ± 1,7 | 0,85 ± 0,00 | 27/27 | 1 boucle (avant plafond) | 1214 s | 42 |
| mistral-medium-3.5:128b (ctx 64k) | 12, 12, 12 | 20,9 ± 5,0 | **0,92 ± 0,08** | 27/27 | 0 | 2595 s | 4 |
| qwen3.8-flash-next:125b-mlx | 12, 12, 12 | 22,4 ± 3,1 | 0,88 ± 0,01 | 25/25 | 2 boucles (> 20 min) | 1314 s | 37 |

Détail : `tirages-zotero-wrr3n6cs.md` et `.csv`. Le recouvrement lexical des existences avec Albert (colonne du rapport détaillé) est trop faible pour tous les modèles, Albert compris contre lui-même (0,66), pour départager : à lire plutôt dans les listes.

## 3. Constats

- **Moteur MLX** : actif uniquement pour les variantes `-mlx` (RUNNER `mlx`) ; les autres modèles tournent sur llama.cpp/Metal. Tous à 100 % GPU.
- **Contexte par défaut d'Ollama (256k)** : mistral-medium débordait sur le CPU (171 Go, 7 % CPU) ; alias `mistral-medium-3.5:128b-ctx64k` (`num_ctx` 65536) créé. À prévoir pour l'application : fixer le contexte (alias ou `OLLAMA_CONTEXT_LENGTH`).
- **gpt-oss:120b local** : même qualité qu'Albert sur les affects, le plus rapide en local, mais l'ontologue des existences s'arrête parfois à 1 existence (2 fois sur 4 passes p_ia).
- **Modèles Qwen « thinking »** : générations parties en boucle (3 cas, > 20 min) ; l'application n'a aucun plafond de tokens ni de durée : à ajouter avant usage local.
- **mistral-medium** : le plus proche des notes humaines (article) et du signe d'Albert (p_ia), 12 existences stables, aucun échec — mais dense et lent (~4-7 tok/s, ~43 min pour 8 documents).
- **ministral-3:14b** : proche des notes humaines sur l'article mais le plus éloigné d'Albert sur p_ia ; sans notes humaines sur p_ia, impossible de dire lequel a raison.

## 4. Pistes de décision (qualité d'abord)

1. Rôle analytique : **mistral-medium-3.5:128b (ctx 64k)** pour les existences et la synthèse de l'ADA (peu d'appels), à confirmer par la notation à l'aveugle des synthèses ; **gpt-oss:120b** local pour l'évaluation des affects quand le volume compte (même qualité qu'Albert, ~5 min pour 8 documents).
2. Rôle rapide : ministral-3:14b (stable, sans boucle) ou qwen3.8:27b-mlx (plus proche d'Albert, mais lent et sujet aux boucles).
3. Avant de trancher : noter à l'aveugle `ada_aveugle-article.md`, et annoter à la main quelques pulsations de p_ia pour disposer d'une référence humaine sur des documents réels.
