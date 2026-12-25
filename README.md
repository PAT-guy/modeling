# GeoModeler

Modélisation géologique 3D dans un seul fichier HTML : rien à installer, aucune donnée envoyée.

**[Ouvrir l'outil](https://pat-guy.github.io/modeling/)** — puis choisis une des sept scènes.

![Anticlinal pétrolier](docs/vue-3d.png)

| Gisement de cuivre | Fossé d'effondrement | Nappe captive |
|---|---|---|
| ![Gisement](docs/gisement.png) | ![Fossé](docs/fosse.png) | ![Nappe](docs/nappe.png) |

## Ce qu'il fait

- **Import** : CSV, Excel (`.xls`), LAS 2.0, collage depuis Excel, relevés de déviation
- **Structure** : couches et couvertures, failles verticales à rejet variable, puits déviés et horizontaux, corps minéralisés : amas, filon ou cheminée, décalés par les failles, avec un type proposé d'après des forages cachés
- **Dessin sur des coupes** : contour du gisement posé à la souris sur des coupes parallèles, relié en 3D, avec la part des passages riches qu'il contient
- **Coupe 3D** : bloc tranché à l'angle voulu, faces pleines et nom de chaque couche
- **Interpolation** : 13 méthodes, dont IDW, krigeage ordinaire, krigeage bayésien empirique et RBF
- **Analyse** : coupe entre puits, isobathes, corrélation de puits, volumes et fourchettes P90–P50–P10
- **Où forer ensuite** : carte d'incertitude (± en mètres), contrôle par validation croisée, et emplacements qui réduisent le plus le doute
- **Exploiter** : carrière à ciel ouvert — fond dessiné sur la carte, gradins et banquettes, tonnage utile et stérile, durée, part bien connue, avancement dans le temps, fosse creusée en 3D et sur la coupe
- **Fosse la plus rentable** : contour optimal d'après prix, coûts et pente des talus, retaillé en gradins ; comparaison à plusieurs prix et bénéfice actualisé
- **Mine souterraine** : chantiers rentables, galeries, rampe, stérile mélangé, bénéfice, sous la fosse s'il y en a une
- **Export** : figure PNG, rapport, PDF, CSV, raster géoréférencé, Shapefile

![Coupe entre puits](docs/coupe.png)

## Recevoir des forages d'un autre outil

[Ore N Co](https://pat-guy.github.io/Ore_N_CO/) envoie ses forages ici d'un bouton. Tout autre outil peut faire de même avec un fichier JSON `geomodeler-forages`, ouvert par « Charger une sauvegarde » : forages (position, azimut, plongée), roche et teneurs de chaque échantillon, relief facultatif. La fonction `stateFromForages` en est la définition exacte.

## Limites

- Les jeux de démonstration sont **synthétiques** ; une grille de points « sismiques » y complète les puits.
- Les couches sont interpolées indépendamment : elles peuvent se croiser là où les puits manquent.
- Failles verticales uniquement, sans pendage.
- Porosité et teneur sont des moyennes par couche ou par corps, pas un champ 3D.
- La fourchette d'un corps minéralisé vient d'un rééchantillonnage des puits ; elle n'inclut ni l'erreur d'analyse ni celle de densité.
- Filon et cheminée supposent un seul corps simple : ni ramification, ni pli en S. Les failles sont verticales, à rejet vertical.
- La fosse optimale suppose la même teneur partout dans un corps et ne compte ni investissement de départ ni piste d'accès.
- La mine souterraine ne vérifie ni la solidité de la roche, ni l'eau, ni l'aération, et ne compte pas l'investissement de départ.
- Une forme dessinée n'a pas de fourchette P90–P50–P10 : elle dépend du dessin.
- Outil d'étude : ne convient pas à une déclaration officielle de réserves ou de ressources.

## Tests

```
npm i playwright && npx playwright install chromium
node tests/smoke.js & node tests/exploitation.js & node tests/fosse.js & node tests/souterrain.js & wait
```
