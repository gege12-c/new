# Plans automatiques

Un athlète choisit son objectif (5 km, 10 km, semi-marathon, marathon, trail, triathlon S, M, L ou Ironman), la date de sa course, son niveau, son volume actuel et ses jours d'entraînement. TriCoach calcule un plan complet jusqu'au jour J. Ses séances arrivent dans le calendrier comme les autres (publiées, sur la montre par intervals.icu ou Suunto, rapprochées des activités, comptées dans la progression). Le plan s'adapte ensuite chaque semaine à ses retours.

Page : **Plan automatique** (`/athlete/plan`), dans la navigation de l'athlète ; aussi depuis « Bien démarrer » sur l'accueil et l'en-tête du calendrier.

## Le plan

Le moteur est dans `src/lib/autoplan` (pur, déterministe, testé). Il reprend la méthode de l'application Allure :

- **Phases** : base, développement, spécifique, affûtage (une ou deux semaines selon l'objectif), semaine de course ; une semaine de récupération toutes les quatre semaines (charge à 72 %).
- **Charge** : du volume actuel (ou d'un minimum selon le niveau) jusqu'au volume de pointe de l'objectif et du niveau, en progression géométrique (6 à 8 % par semaine au plus) ; affûtage à 80 puis 60 % du pic.
- **Séances** : rôles fixes par semaine (course : qualité 1, footing, qualité 2, récupération, sortie longue ; triathlon : natation 1 à 3, vélo qualité, vélo endurance, sortie longue vélo, course qualité, footing, sortie longue course), contenu selon la phase, le niveau et l'avancement dans la phase (VMA courte, VMA longue, seuil, allure spécifique, côtes, fartlek ; sweet spot, tempo, allure course à vélo ; CSS, technique, allure course en natation ; enchaînement vélo-course).
- **Placement** : sortie longue le jour choisi, séances de qualité espacées, récupération le lendemain de la sortie longue ; en triathlon, deux séances le même jour si les jours manquent (natation d'abord).
- **Tests** : sans allure seuil (niveau intermédiaire ou confirmé), un test VMA de 6 minutes la première semaine, et un nouveau en début de phase spécifique pour un plan de 12 semaines et plus ; sans CSS en triathlon, un test 400 m + 200 m. Le résultat s'enregistre sur la page du plan et devient un seuil daté du profil (allure seuil = 86 % de la VMA ; CSS = (T400 − T200) / 2).
- **Débutant à faible volume** (moins de 8 km par semaine) : course-marche les six premières semaines.

### Intensités

Toutes les cibles sont relatives, comme celles des séances types : % de la vitesse au seuil en course (allure seuil ≈ 86 % de la VMA), % de FTP à vélo, % de la CSS en natation. L'affichage, les totaux et les envois vers la montre les résolvent avec les seuils de l'athlète en vigueur à la date de la séance. Sans allure seuil ou sans CSS, la cible devient l'effort ressenti (RPE) : rien n'est inventé.

| Zone (course) | % de la vitesse au seuil | RPE sans seuil |
| --- | --- | --- |
| Récupération | 67–74 | 2–3 |
| Endurance fondamentale | 76–84 | 3–4 |
| Allure 10 km (fartlek) | 102–106 | 6–7 |
| Seuil | 97–102 | 7–8 |
| VMA longue | 107–110 | 8–9 |
| VMA courte (30/30, côtes) | 113–119 | 8–9 |
| Allure de course | 5 km 105–108 ; 10 km 101–104 ; semi 95–98 ; marathon 89–92 ; triathlon S 98–102, M 93–97, L 86–90, Ironman 79–83 | selon la distance |

Vélo (% de FTP) : récupération 45–55, endurance 56–75, tempo 76–87, sweet spot 88–94, allure course S 92–100, M 86–93, L 76–83, Ironman 66–74. Natation (% de la CSS) : facile 80–86, endurance 87–93, technique 93–96, vitesse critique 98–101, allure course 91 à 98 selon le format, vite 104–110.

## L'adaptation

Chaque semaine se règle sur la précédente, à partir des retours de l'athlète :

| Retour de la semaine | Semaine suivante |
| --- | --- |
| Blessure ou maladie notée au calendrier, ou deux séances jugées trop dures | −20 %, séances de qualité plus faciles |
| Une séance trop dure, ou trois séances dures | −10 % |
| Moins de 80 % du temps prévu fait (au moins la moitié des séances renseignées) | −8 % (−15 % sous 60 %) |
| Deux séances manquées ou plus, et au moins la moitié de la semaine | −10 % : on ne rattrape pas |
| Deux séances trop faciles, rien de dur ni de manqué | +5 % |

- « Trop dure », « dure », « trop facile » : l'effort ressenti déclaré (RPE de 1 à 10) comparé à l'effort attendu pour la séance (de 2 pour une récupération à 7,5 pour de la VMA) : 2,5 points au-dessus, trop dure ; 1,5, dure ; 2,5 en dessous, trop facile. La comparaison se fait avec la séance telle qu'elle était au calendrier (durée et effort attendu gardés avec elle).
- Dans la semaine même, une séance jugée trop dure, ou une blessure ou une maladie notée, allège les séances de qualité qui suivent ; une séance un jour noté « Blessure » ou « Maladie » devient du repos ou un footing très léger.
- Un jour noté « Indisponible » n'a pas de séance.
- Les retours viennent des déclarations de l'athlète (faite, en partie, pas faite, RPE) et des activités rattachées venues d'intervals.icu ou d'un fichier FIT. **Jamais de Strava** : l'accord API Strava interdit d'en tirer des analyses, même dérivées (§5.4), et le plan en est une. Les activités Strava restent visibles et rapprochées des séances ; elles aident l'athlète à déclarer, rien de plus.

### Quand les séances changent

À l'ouverture de l'accueil, du calendrier ou de la page du plan, l'application recalcule le plan si quelque chose a changé depuis le dernier calcul (empreinte des paramètres, des seuils utiles et des retours) ; sinon rien ne se passe. Elle réécrit alors les séances **à venir, à partir du lendemain** :

- une séance que le plan veut autrement est remplacée ; une séance qu'il ne veut plus (jour devenu indisponible) est retirée ; une place nouvelle est créée ;
- une séance **modifiée, déplacée, commentée, déclarée, rapprochée d'une activité, avec des modifications en attente, ou supprimée** par l'athlète ou son coach n'est plus jamais réécrite ni recréée : la base garde, pour chaque séance du plan, l'empreinte de ce qu'elle a écrit, et une séance supprimée laisse sa place vide ;
- le passé n'est jamais réécrit ;
- un seul envoi vers la montre par mise à jour, quel que soit le nombre de séances.

« Recalculer maintenant » force le calcul. « Arrêter le plan » retire du calendrier les séances à venir encore intactes ; les autres restent.

## La base

Migration `20261213000000_auto_plans.sql` (détails dans [SCHEMA.md](SCHEMA.md#plans-automatiques)) : tables `auto_plans` (un plan en cours par athlète) et `auto_plan_sessions` (place, séance, empreinte), fonctions `create_auto_plan`, `sync_auto_plan` et `stop_auto_plan` (« security invoker », appelables par l'athlète seul ; ses coachs voient le plan, ne le pilotent pas). Le plan se calcule dans l'application ; la base l'écrit en une transaction.

## Limites

- Le plan s'adapte quand l'athlète ouvre TriCoach (accueil, calendrier, plan) : sans visite, ses séances restent celles prévues (sans retour, il n'y a rien à adapter, sauf les activités reçues de la montre).
- Les intensités suivent les seuils du profil ; le plan ne les corrige pas d'après les ressentis (les tests, enregistrés comme seuils, s'en chargent).
- Les paramètres d'un plan ne se modifient pas : on l'arrête et on en crée un autre (les séances faites restent).
- Le coach ne crée pas encore de plan automatique pour un athlète.
