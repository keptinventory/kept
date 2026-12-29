---
title: Lieux, pièces et boîtes
description: "L'arborescence dans laquelle tout se trouve : lieux, pièces et endroits, boîtes et contenus, Sans emplacement, les présentations d'un lieu (Liste, Grille, Graphe, Tableau, Carte), et Sélection pour plusieurs objets à la fois."
---

Tout se trouve dans une arborescence : un lieu (Maison, Garage, une unité de stockage) contient des **pièces et endroits** ("pièce ou endroit" est le mot de Kept pour désigner n'importe quel emplacement), qui contiennent des objets. Un objet peut être une **boîte ou contenant** qui contient d'autres objets, aussi profondément que vous le souhaitez. Chaque lieu possède également **Sans emplacement**, pour les objets qui n'ont pas encore d'emplacement.

- Sur un lieu, une pièce ou un endroit, ou une boîte, **Ajouter ici** ajoute un Objet, une **Boîte / contenant** ou une **Pièce ou endroit**, ou [meuble à compartiments](#mobilier-à-compartiments).
- Les listes possèdent une zone de recherche, **+ Filtrer**, des **Vues** enregistrées, et un bouton **Affichage** pour l'ordre de tri et le regroupement. Les filtres vivent dans l'adresse, donc une liste filtrée peut être mise en signet ou partagée.
- **Sélectionner** (à côté de la zone de recherche, pour toute personne pouvant modifier des objets) coche les objets dans la liste d'un lieu, d'un emplacement ou d'une boîte, en Liste ou Grille. Cliquez ou touchez n'importe où sur une ligne pour la cocher ; **⌘/Ctrl+clic** ouvre toujours l'objet dans un nouvel onglet. **Maj+clic** sur une ligne (ou **Maj+Espace** sur sa case à cocher) pour cocher toutes les lignes à partir de celle que vous avez cochée en dernier. Ensuite : **Déplacer**, **Ajouter des tags…** ou **Supprimer des tags…**, **Définir un champ…**, **Prendre** (dans le plateau), **Imprimer les étiquettes**, **Ajouter à un sinistre** et **Dossier de sinistre** (propriétaires et administrateurs, où Reçus et garanties se trouvent), ou **Mettre à la corbeille**. La barre est celle du [Tableau](/fr/users/spreadsheet/).
- **Définir un champ…** attribue une valeur unique (type, marque, modèle, état et autres) à chaque objet sélectionné. Les modifications sont marquées **Pas encore enregistré** et attendent jusqu'à **Enregistrer N changements** ; un **Annuler** rétablit toute la sauvegarde. Cela nécessite une connexion. Si quelqu'un a modifié l'un d'entre eux pendant ce temps-là, cet élément attend : **Garder ma version** ou **Garder leur version**.
- **Mettre à la corbeille** prend jusqu'à 200 éléments à la fois et nécessite une connexion. Il demande d'abord ce qu'il advient du contenu d'une boîte (le déplacer dehors ou le jeter aussi) et concernant tout objet prêté, puis un **Annuler** les ramène tous.
- **Ordre :** les emplacements et les objets sont lus de A à Z avec les nombres dans l'ordre (Boîte 2 avant Boîte 10), identique dans l'application, hors ligne, dans les exportations et pour les applications IA. Les étages viennent d'abord, dans leur propre ordre. Sur un emplacement, **Affichage → Objets : trier par** ordonne ses objets ; ses emplacements restent de A à Z.
- **Votre propre ordre :** sur un emplacement, **Gérer → Ordre des emplacements ici → Ordre personnalisé** place les emplacements internes dans l'ordre que vous choisissez : faites-en glisser un par sa poignée, ou utilisez les flèches haut et bas à côté de chacun (clavier et lecteurs d'écran aussi). **De A à Z** revient à tout moment, et passer à nouveau à **Ordre personnalisé** rétablit votre ordre. L'arborescence, la carte, les exportations et les applications IA le suivent.
- **Ordre des étages :** sur la page d'un lieu, **Ordre des étages** fixe l'ordre des étages de son niveau supérieur de la même façon : faites-en glisser un, ou utilisez les flèches haut et bas à côté. La carte les empile dans cet ordre, le premier est le rez-de-chaussée. Les autres emplacements du niveau supérieur d'un lieu restent de A à Z. Il apparaît dès qu'il y a deux étages, pour toute personne pouvant modifier ce lieu.
- **Transformer des emplacements en boîtes…** sur la page **Gérer** d'un emplacement, elle liste les emplacements internes : cochez-en quelques-uns, ou **Tout sélectionner**, et ils deviennent des boîtes en une seule étape, chacun conservant son ID, son étiquette et son contenu. Un emplacement contenant d'autres emplacements ne peut pas être sélectionné : une boîte ne contient que des objets. Le **Annuler** du toast les ramène tous en tant qu'emplacements, tels qu'ils étaient ; il reste dans l'historique pendant 7 jours.
- **L'assistant et les applications IA** peuvent faire de même : renommer un emplacement, changer son type ou son icône, le déplacer, définir ses champs, l'ordre des emplacements qu'il contient ou des étages du niveau supérieur, et transformer des emplacements en boîtes (`update_place` et `turn_into_boxes`, [clients MCP](/fr/users/mcp-clients/)). L'assistant affiche une carte pour confirmation préalable ; **Annuler** fonctionne comme dans l'application.
- **L'arborescence des emplacements** (à côté de la page sur un ordinateur, **Tous les emplacements** sur un téléphone) affiche les boîtes sous chaque emplacement avec le nombre d'objets qu'elles contiennent, jusqu'à 50 par emplacement, puis **+N boîtes**. La flèche située à côté d'un emplacement replie ce qui se trouve dessous ; **Tout replier** et **Tout déplier** agissent sur tous les emplacements d'un coup. Kept mémorise vos replis pour votre compte, sur chaque appareil. Les emplacements situés au-dessus de la page que vous consultez restent ouverts, même après **Tout replier**.
- **Y glisser des objets :** faites glisser un objet d'une liste (celle d'un lieu, d'un emplacement ou d'une boîte) sur un emplacement ou une boîte de l'arborescence, ou sur un emplacement de la liste, et il y est déplacé. Avec **Sélectionner** actif, faites glisser l'un des objets cochés pour les déplacer tous. Un emplacement qui ne peut pas les recevoir ne s'allume pas : là où ils sont déjà, une boîte sur elle-même, ou un lieu que vous pouvez seulement consulter. Un seul objet déposé sur une baie ouvre sa position pour lui donner une unité ; d'ici là, la baie le montre comme non placé. **Annuler** dans la notification les remet en place. Sans glisser (clavier, lecteur d'écran, téléphone ou tablette) : **Sélectionner**, cochez, puis **Déplacer**.
- **Où elle se place :** à côté de la page à partir de 1280 px de large, dans la page (**Tous les emplacements**) dans une fenêtre plus étroite. **Paramètres → Moi → Affichage → Arborescence des emplacements → Toujours à côté** la garde à côté de la page dans une fenêtre plus étroite aussi : à partir de 768 px avec la barre latérale réduite, de 1024 px avec elle ouverte. Un téléphone l’affiche toujours dans la page : à côté, la page serait trop étroite pour être lue. Cet appareil mémorise ce choix.
- **Sa largeur** (partout où elle est à côté de la page) : faites glisser la ligne le long du bord de l'arborescence, ou concentrez-vous dessus et utilisez les touches fléchées, Début et Fin. **Réduire les emplacements**, le bouton en haut de l'arborescence, le réduit pour laisser toute la place à la page ; **Développer les emplacements** le rétablit. Cet appareil mémorise les deux.
- **Elle garde sa place :** ouvrez un emplacement ou une boîte depuis l'arborescence, et sur la page suivante elle reste défilée là où elle était : vous parcourez les boîtes d'une pièce l'une après l'autre. En arrivant depuis la recherche, un lien ou une étiquette scannée, elle défile pour montrer la ligne de la page elle-même. Au clavier, le focus reste sur cette ligne. **Revenir en haut**, après la dernière ligne d'une longue arborescence, remonte jusqu'au lieu.
- Sur un lieu, **Les ranger** parcourt **Sans emplacement** un objet à la fois avec un sélecteur d'emplacement.
- Une boîte ouverte depuis son étiquette affiche une grille de photos de son contenu.
- **Présentations :** la page d'un lieu bascule entre **Liste**, **Grille**, **Graphe**, **Tableau** et **Carte**, chacune avec son icône. **Graphe** représente le lieu sous forme de graphe de ses étages, pièces, boîtes et objets, en 2D ou 3D ([Le graphe](/fr/users/graph/)). **Tableau** affiche ses objets sous forme de tableau, sur un écran de 1024 px de large ou plus ([Vue du tableau](/fr/users/spreadsheet/)), donc un téléphone montre Liste, Grille, Graphe, Carte. **Carte** montre le lieu en 3D, étage par étage, avec ses pièces, étagères et boîtes ([La carte des lieux](/fr/users/location-map/)). Le menu **Affichage** de la liste propose le même choix. La page propre d'un emplacement (hors Sans emplacement) possède également ce commutateur, sans Tableau. Kept mémorise la présentation pour chaque lieu et chaque emplacement sur cet appareil.
- **Grille** affiche les emplacements et les objets d'un lieu ou d'une pièce sous forme de tuiles, sous les mêmes intitulés Emplacements et Objets que la Liste ; chaque intitulé se replie. **Affichage → Taille** choisit **Petit**, **Moyen** ou **Grand** pour les tuiles (3, 2 ou 1 par rangée sur un téléphone), et Kept mémorise votre préférence de taille sur cet appareil.
- Sur un ordinateur ou une tablette, la barre latérale indique le lieu où vous vous trouvez : sur sa page, ainsi que sur ses pièces, objets, boîtes et paramètres.
- **Une photo de couverture :** une pièce, un coin, un meuble ou un compartiment a une photo de couverture, comme un objet. Sur la page de l'emplacement, **Ajouter une photo de couverture** en prend une avec **Prendre une photo** ou **Choisir une photo**, ou choisit l'une des photos de l'emplacement ; **Changer la couverture** recommence. La couverture s'affiche en haut de la page de l'emplacement, sur sa ligne et sa tuile en Liste et Grille, dans la recherche, sur la carte du plan et quand son étiquette est scannée ; sans elle, son icône s'affiche. **Modifier les photos** règle l'ordre et la couverture ([Photos](/fr/users/photos-paperwork/)). Propriétaires, administrateurs et membres le peuvent ; les lecteurs la voient. Les [photos de pièce](/fr/users/room-photos/) peuvent garder une photo comme couverture de la pièce.
- **Une icône à lui :** une pièce, un coin, un meuble ou un compartiment affiche l'icône de son type jusqu'à ce que vous en choisissiez une autre. Sur la page de l'emplacement, **Renommer → Changer d’icône** ouvre le sélecteur d'icônes : d'abord des pièces et des meubles, et sa recherche trouve n'importe quelle autre icône. **Utiliser l’icône du type** y revient. Elle s'affiche dans l'arborescence des emplacements, dans les listes, dans la recherche et quand vous choisissez un emplacement où déplacer quelque chose, et l'historique montre l'ancienne et la nouvelle. Propriétaires, administrateurs et membres peuvent la changer, et **Annuler** remet l'ancienne.

![Un lieu dans la grille avec de petites tuiles : l'en-tête Emplacements, 9 au-dessus des pièces, puis l'en-tête Objets, 20+ au-dessus des objets, six tuiles par rangée, chacune avec son nom uniquement](../../../../assets/screens/grid-desktop-light.webp)

![La même grille en thème sombre](../../../../assets/screens/grid-desktop-dark.webp)

Les liens utilisent des identifiants, jamais le chemin, donc déplacer un objet ne rompt jamais un lien vers celui-ci.

## Mobilier à compartiments

Une étagère cube, une bibliothèque ou une armoire à tiroirs constitue un seul emplacement, et chaque cube, étagère ou tiroir est un emplacement intérieur, avec son propre nom, son étiquette et, si vous le souhaitez, son propre code. Une baie serveur est aussi un meuble, mesurée en unités de rack ([Baies](#baies)).

- **Ajouter ici → Pièce ou endroit → Meuble à compartiments…** crée le meuble et tous ses compartiments en une seule étape. Choisissez un modèle : une étagère cube 1 × 4, 2 × 2, 2 × 4, 4 × 4 ou 2 × 8, une bibliothèque (6 étagères), une armoire à tiroirs (9) ou une unité de rangement (4). Modifiez le nombre d'étagères ou de tiroirs avant de l'ajouter. Le type du meuble est **Meubles** ; ses compartiments sont **Case**, **Étagère** ou **Tiroir**.
- **Comment il est posé :** une étagère cube qui n'est pas carrée peut être **Debout** ou **Couché**. Une étagère cube 2 × 4 debout comporte 4 rangées de 2 ; couchée, 2 rangées de 4. Les compartiments sont construits selon son orientation.
- **Comptage :** de la gauche supérieure, ligne par ligne, tel que vous le voyez devant vous. Un 4 × 4 va de Case 1 à Case 16 ; un 2 × 4 sur le côté a de 1 à 4 sur la rangée du haut et de 5 à 8 sur la rangée du bas. La feuille montre les numéros avant que vous l'ajoutiez. Les **noms des compartiments** utilisent `{n}` pour le numéro, `{row}` pour la rangée et `{col}` pour la colonne. `{parent}` est le code propre du meuble et `{parent_name}` son nom : `{parent}-F{row:02}{col:02}` nomme les cases `KX06-F0101`, et ainsi de suite.
- **Codes :** **Son propre code** attribue un code au meuble (`KX01`), et **Codes des compartiments** définit un modèle pour les compartiments, tel que `{parent}-F{col:02}{row:02}` : `{parent}` représente le code du meuble, `{col:02}` la colonne sur deux chiffres. Un 4 × 4 obtient alors `KX01-F0101` à `KX01-F0404`. Chaque code est vérifié par rapport à la règle de format du lieu (**Paramètres → le lieu → Général → Vos propres codes**) et par rapport aux codes existants ; s'il ne convient pas, rien n'est créé et Kept attribue un nom au code. La lecture ou la recherche d'un code permet de trouver son compartiment.
- **Annuler :** le **Annuler** du toast place le meuble et ses compartiments dans la corbeille et libère leurs codes, tant qu'aucun objet n'y a été placé ou modifié depuis. **Restaurer** depuis la corbeille reprend les codes, sauf si autre chose en a pris un entre-temps.
- **Étiquettes :** sur le nouveau meuble, **Tout étiqueter ici** imprime une étiquette pour lui et pour chaque compartiment, dans l'ordre de comptage.
- **Sa page** affiche les compartiments tels qu'ils sont, numérotés comme leurs étiquettes. Appuyez sur un compartiment pour l'ouvrir. **Imprimer leurs étiquettes** les imprime à nouveau tous, dans l'ordre de comptage, avec les noms qu'ils ont actuellement.
- **Mettre à la corbeille :** ses compartiments partent à la corbeille avec lui et reviennent avec lui lors de **Restaurer**. Si quelque chose se trouve dans le meuble ou dans un compartiment, Kept ne pose la question que pour cela : **Les déplacer vers** la pièce où il se trouve (ou **Choisir un autre emplacement**), ou **Les mettre aussi à la corbeille**. Une boîte part telle quelle, avec ce qu'elle contient. Un emplacement que vous avez ajouté vous-même au meuble compte comme quelque chose dedans. Le **Annuler** du toast remet chaque chose dans son compartiment. Ses codes et ceux de ses compartiments sont libres tout de suite ; **Restaurer** ou **Annuler** reprend chacun, sauf si autre chose l'a pris entre-temps.

### Ajouter des compartiments à un emplacement

Une étagère, une armoire ou un coffre créé comme simple emplacement peut recevoir des compartiments plus tard, sans le créer à nouveau.

- **Ajouter des compartiments…** se trouve sous **Gérer**, sur la page d'un emplacement qui n'en a pas. Remplissez-le comme **Meuble à compartiments…** : un modèle, comment il est posé, le nombre d'étagères ou de tiroirs, les noms et les codes des compartiments. Aucun nom ni emplacement parent n'est demandé : c'est cet emplacement.
- L'emplacement garde son nom, son type, ses codes, son étiquette, sa photo et son contenu, et rien n'est déplacé. Ses compartiments sont créés à l'intérieur.
- `{parent}` dans un nom ou un motif de code est le premier code propre de l'emplacement. Un emplacement sans code ne peut pas utiliser `{parent}` dans **Noms des compartiments** ni dans **Codes des compartiments (facultatif)** : Kept le dit et ne crée rien. Utilisez un motif sans lui, et laissez les codes vides si vous n'en voulez pas.
- En **Ordre personnalisé**, les nouveaux compartiments viennent après les emplacements déjà présents. De A à Z, ils sont triés avec eux.
- **Annuler** retire les compartiments, tant que rien n'y a été mis ni changé depuis : aucun objet ni emplacement dans l'un d'eux, aucun changement de nom, aucun code, aucun nouvel ordre entre eux. C'est refusé si le meuble a été tourné, fusionné, divisé ou a changé de disposition, et après **Tout étiqueter ici**, car cela donne des ID courts aux compartiments. Renommer ou déplacer l'emplacement lui-même ne l'empêche pas. Il redevient ensuite un simple emplacement et propose de nouveau **Ajouter des compartiments…** ; **Restaurer** depuis la corbeille les ramène comme de simples emplacements à l'intérieur, avec leurs codes, sauf si autre chose en a pris un entre-temps.
- **Où ce n'est pas proposé :** l'application n'affiche pas **Ajouter des compartiments…** sur un meuble qui a déjà des compartiments (changez plutôt sa disposition), une baie, un compartiment, la zone **Sans emplacement**, un étage, ni un emplacement qui contient encore des compartiments d'un autre meuble, laissés là par une ancienne version lors d'un déplacement ou d'une fusion (sortez-les d'abord). Si on le demande directement, par l'API ou une application IA, Kept refuse chaque cas avec sa propre phrase.
- **Un meuble enregistré comme pièce :** un emplacement ajouté au sommet d'un lieu ou sur un étage est une **Pièce** si vous n'avez pas choisi un autre type. **Ajouter des compartiments…** y est grisé : changez d'abord son type sous **Renommer**, en **Placard** ou **Endroit**.
- Les **applications IA** peuvent le faire avec `update_place` et un `template` ([clients MCP](/fr/users/mcp-clients/#les-outils)).

### Retourner le mobilier

- **Le tourner…** sur la page du meuble, pour une étagère cube qui n'est pas carrée.
- **Son haut est maintenant :** **À droite** ou **À gauche**, lorsque vous lui faites face. Chaque compartiment se déplace avec l'unité, avec ses objets et son étiquette imprimée.
- **Ses compartiments** sont demandés à chaque fois, car les étiquettes sont déjà appliquées :
  - **Renuméroter :** chaque compartiment reçoit le numéro, le nom et le code de l'endroit où il se trouve maintenant, comptés à nouveau depuis le coin supérieur gauche. Un ancien code fonctionne toujours : il ouvre le compartiment actuellement situé à l'emplacement qu'il avait nommé. Réimprimez les étiquettes pour les nouveaux noms.
  - **Conserver les codes :** seule son orientation change. Chaque compartiment conserve son numéro, son nom et ses codes.
- La feuille montre la nouvelle grille avant que vous ne la retourniez. Un nom ou un code que vous avez vous-même saisi reste associé à son compartiment, quel que soit le cas.
- **Annuler** le rétablit, avec ses numéros, noms et codes intacts, tant qu'aucun changement n'a été effectué dessus depuis.

### Fusionner et diviser les compartiments

Un insert de cube ou une étagère retirée fusionne deux ou plusieurs compartiments en un seul.
- **Fusionner ou diviser…**, puis appuyez sur des compartiments côte à côte formant un rectangle, et sélectionnez **Fusionner**.
  Celui en haut à gauche reste, avec son numéro, son nom et son code. Les autres sont envoyés à la corbeille ; leurs codes et leurs étiquettes imprimées ouvrent le compartiment fusionné, et leur contenu y est déplacé.
- Pour diviser un compartiment fusionné, appuyez dessus et sélectionnez **Diviser**. Chaque cellule revient avec son code et son étiquette ; les objets restent dans celui en haut à gauche.
- **Annuler** inverse l'opération dans les deux cas. Les compartiments qu'**Annuler** retire vont à la corbeille, et **Restaurer** depuis la corbeille les ramène, avec leurs codes, sauf si autre chose en a pris un entre-temps.
- **Vos propres modèles :** **Paramètres → Compte → Modèles → Meubles** contient les modèles d'emplacement personnels du compte : cubes alignés et empilés (debout), étagères ou tiroirs, les types, les noms et le motif de code, partagés avec les lieux que vous sélectionnez. Les propriétaires et administrateurs les créent ; toute personne pouvant ajouter des emplacements les utilise.
- **Image, lien et dimensions d'un modèle :** un modèle peut avoir une image (une photo du produit ou un dessin), un lien vers le produit et ses dimensions extérieures en centimètres. Les meubles faits à partir de ce modèle affichent l'image, marquée **Du modèle**, jusqu'à avoir leur propre photo. **Copier** sur un modèle ouvre le formulaire rempli avec ses valeurs et son image, nommé « … (copie) » ; un nouveau modèle peut **Partir de** un modèle intégré ou de l'un des vôtres.
- Les **applications IA** peuvent faire de même : `create_place` prend un `template`, et `update_place` un `template`, un `turn` ou un `layout` ([clients MCP](/fr/users/mcp-clients/#les-outils)) ; là, un changement de disposition ne fait qu’ajouter et ne retire aucun compartiment. La fusion et la division restent dans l'application. `list_place_templates` liste les modèles intégrés et les vôtres, `create_place_template` en crée un ou en copie un avec `from`, et `update_place_template` en modifie un ; `create_place` accepte aussi un modèle par son nom.

### Changer la disposition

**Changer la disposition…** sur la page du meuble, quand une étagère cube gagne une rangée, qu’une bibliothèque perd une tablette, ou que des cases deviennent des tiroirs.

- **Ses compartiments sont** : **Cases**, **Étagères** ou **Tiroirs**. Les étagères et les tiroirs forment une colonne : passer des cases aux tiroirs en garde une colonne.
- **Taille :** des cases **En largeur** et **En hauteur**, ou combien d’étagères ou de tiroirs, tel qu’il se tient maintenant.
- **Les nouvelles rangées vont** **En bas** ou **En haut**, et **Les nouvelles colonnes vont** **À droite** ou **À gauche** ; pour des étagères et des tiroirs, c’est **Les nouveaux vont**. Quand il rétrécit, le même choix devient **Rangées retirées** et **Colonnes retirées**, ou **Retirés** pour des étagères et des tiroirs : elles partent par ce bout.
- **Ses compartiments** est demandé à chaque fois, comme pour le tourner. **Renuméroter** les recompte depuis le haut à gauche, chacun avec le numéro, le nom et le code de sa nouvelle position ; un code dont l’emplacement disparaît est libéré. **Conserver les codes** garde chaque numéro, nom et code, et numérote les nouveaux compartiments après eux et après ceux que vous avez mis seuls à la corbeille. **Renuméroter** ne compte pas ce qui est à la corbeille : en restaurer un plus tard peut donc répéter un nom.
- La feuille montre la grille après le changement, les nouveaux compartiments marqués **Nouveau**, et la liste **Retirés**, avec ce que chacun contient. Une coupe à travers un compartiment fusionné est refusée : divisez-le d’abord.
- **Ce qu’ils contiennent va dans** n’est demandé que si un compartiment retiré contient quelque chose : le meuble lui-même, ou un compartiment qui reste. Seuls les compartiments vides vont à la corbeille, et leurs codes sont libres aussitôt.
- **Annuler** le remet comme il était, compartiments, codes et contenu compris, tant que rien n’y a changé depuis. Les compartiments qu'**Annuler** retire vont à la corbeille, et **Restaurer** depuis la corbeille les ramène, avec leurs codes, sauf si autre chose en a pris un entre-temps.
- **Restaurer** depuis la corbeille ramène un compartiment retiré comme un simple emplacement dans le meuble, pas dans sa grille ; **Annuler** le remet dans la grille, sauf s’il a reçu depuis ses propres compartiments : il revient alors aussi comme un simple emplacement.
- **Un compartiment mis seul à la corbeille** garde sa place dans la grille : un changement de disposition ou une rotation le déplace avec sa rangée et sa colonne, et **Restaurer** ou **Annuler** l’y remet. Si sa rangée ou sa colonne a été retirée, ou si sa place est prise, il revient comme un simple emplacement dans le meuble.
- **Un compartiment que vous déplacez ailleurs** quitte la grille et y devient un simple emplacement. **Annuler** le remet à sa place si elle est encore libre.

### Baies

Une baie de 19 ou de 10 pouces est un meuble mesuré en unités de rack (U). Un équipement est un objet dedans : combien d'unités il occupe, et à quelle unité il commence.

- **Ajouter ici → Pièce ou endroit → Meuble à compartiments…**, puis un modèle de baie : **Baie 19 pouces, 42U**, **Baie 19 pouces, 24U**, **Coffret mural, 12U**, **Coffret mural, 6U** ou **Baie 10 pouces, 8U**. Changez ses **Unités** (de 1 à 60) et si elles sont **Numérotées depuis** **Le bas** (U1 en bas, l'usage courant) ou **Le haut**. Une baie n'a pas de compartiments ; **Son propre code (facultatif)** reste possible.
- **Sa page** montre la baie (**Vue de** **Devant** ou **Arrière**) de haut en bas : chaque équipement à ses unités (`U11`, `U5–U6`) et les unités libres entre eux, **Vide**. Les unités s'écrivent comme les rails les impriment, dans toutes les langues.
- **Mettre un équipement :** déplacez un objet dans la baie comme dans n'importe quel emplacement. Il apparaît sous **Pas encore placé**, et **Le placer** demande **Commence à** (son unité du bas, ou celle du haut dans une baie numérotée depuis le haut), la **Hauteur** en unités de rack (demi-unités aussi, comme 1,5), la **Face** (**Devant** ou **Arrière**) et la **Profondeur**. **Pleine profondeur** occupe l'unité des deux côtés, **Demi-profondeur** seulement du sien : un switch devant et une tablette derrière peuvent partager une unité.
- **Refusé :** deux équipements dans la même unité du même côté, ou un équipement qui dépasse le haut de la baie. Kept nomme l'équipement déjà là et n'enregistre rien.
- **Hauteur 0** désigne un équipement à côté des rails, comme une multiprise : il n'occupe aucune unité et figure sous **À côté des rails (0U)**.
- **La page de l'objet** affiche **Dans la baie** : la baie, les unités et la profondeur, avec **Modifier**. **Le retirer de son unité** libère l'unité et laisse l'objet dans la baie.
- **Sortir un équipement** de la baie libère son unité ; s'il y revient, il est de nouveau **Pas encore placé**. **Annuler** rétablit une position, sauf si quelqu'un a pris cette unité entre-temps.
- **Vos propres modèles de baie :** dans les modèles de meubles des réglages du compte, choisissez
  **Baie** sous **Compartiments**, puis ses **Unités**, **Numérotées depuis**, **Largeur de la
  baie** (19 ou 10 pouces) et **Fixation**. Une baie n’a pas de compartiments, donc ni noms ni
  codes pour eux. Elle figure avec les baies intégrées quand vous ajoutez un meuble et crée cette
  baie ; **Partir de** prend une baie intégrée et **Copier** copie la vôtre.
- **Déplacer un équipement** sur sa page : faites-le glisser sur des unités libres (à la souris),
  ou appuyez sur **Déplacer**, puis les flèches haut et bas, chaque pas lu à voix haute (« U9,
  pleine profondeur »), et Entrée pour le poser ou Échap pour le remettre (quitter le focus le
  remet aussi). Rien n’est enregistré avant qu’il soit posé ; **Annuler** le remet.
- **Mettre quelque chose ici** sur des unités libres : cherchez une chose de ce lieu par son nom
  ou son code, ou tapez un nom sous **Ou ajoutez une nouvelle chose**, puis dites où elle va dans
  la fenêtre qui s’ouvre sur ces unités. Une chose venue d’ailleurs entre dans la baie à
  l’enregistrement ; si son unité a été prise entre-temps, elle retourne là où elle était.
- **Modifier la baie** change ses **Unités** et **Numérotées depuis**. Les équipements restent en
  place ; seuls les numéros de leurs unités changent. Moins d’unités sont refusées tant qu’un
  équipement est au-dessus du nouveau haut (« Switch est au-dessus de U10 : descendez-le
  d’abord. »).
- **Configurer comme baie :** un lieu dessiné sur le plan comme baie serveur ou baie murale a
  **Configurer comme baie** sur sa page, avec les unités de sa forme. Ce qu’il contient reste,
  **Pas encore placé**. **Annuler** défait la configuration tant qu’aucun équipement n’y est placé.
- **Adresses d’unité :** une baie avec son propre code a une adresse par unité, son code puis
  l’unité : `RACK1-U12`. Scannez-la ou cherchez-la pour ouvrir l’équipement de cette unité, ou la
  baie à cette unité si elle est libre ; le même code sur deux lieux demande laquelle. Un vrai
  code, numéro de série ou code-barres avec ce texte l’emporte toujours. Les adresses demandent
  une connexion.
- **Hors ligne**, la page d’une baie se lit dans la copie du téléphone ; déplacer un équipement
  attend une connexion.
- Les **applications IA** peuvent faire de même : `create_place` prend un modèle de baie avec
  `units` et `numbering` ; `update_place` prend `rack` (`units`, `numbering`, `width` 19 ou 10,
  `mount` floor ou wall) pour configurer un lieu comme baie ou en modifier une ; `update_thing`
  prend `rack_units` et `rack_at` ; et `search_things` trouve l’équipement à une adresse ([Clients MCP](/fr/users/mcp-clients/#les-outils)).

## Son icône

Chaque lieu peut avoir sa propre icône, pour que Maison, Garage et un box de stockage se
distinguent.

- **La choisir :** **Paramètres du lieu → Général → Icône**, pour les propriétaires et les
  administrateurs. **Changer d’icône** ouvre le sélecteur d’icônes des types : d’abord des maisons,
  des bâtiments et d’autres lieux, et sa recherche trouve n’importe quelle autre icône. En choisir
  une l’enregistre.
- **Où elle s’affiche :** le menu, l’accueil, Plus, les lieux dans les paramètres (supprimés
  compris), la recherche, la page du lieu et le centre de son graphe.
- **Aucune choisie :** l’icône du type s’affiche, comme avant. **Utiliser l’icône du type** y
  revient.
- Tous ceux qui peuvent ouvrir le lieu voient son icône. L’historique dit qui l’a changée et quand.
  Un export du lieu l’emporte, et importer cet export la rétablit.

## Dimensions : est-ce que ça rentre ?

Un lieu peut avoir des dimensions, un objet aussi ([Objets](/fr/users/things/#taille)), pour que Kept dise
si un objet rentre avant que vous le déplaciez.

- **L’intérieur d’un emplacement :** sur sa page, **Taille → Ajouter des dimensions** : sa
  largeur, sa profondeur et sa hauteur intérieures, dans vos unités (**Paramètres → Moi → Affichage →
  Unités**). Un placard, un tiroir, une étagère. Les trois, ou aucune.
- **Un meuble** prend aussi ses dimensions **Extérieur**, et chaque compartiment en tire son
  intérieur : la largeur partagée entre ses colonnes et la hauteur entre ses rangées, moins les
  planches comme la carte les dessine (le cadre et les séparations d’une étagère à cubes ; les
  planches de 18 mm, le socle et le fond d’une bibliothèque ou d’une commode ; les montants et les tablettes d’une étagère ouverte, 40 cm au plus sur celle du haut). La page d’un
  compartiment dit **D’après les dimensions de** son meuble. Donnez à un compartiment son propre
  intérieur si son étagère est ailleurs ; le sien l’emporte. Une étagère à cubes sans dimensions
  prend les cubes de 33 cm que la carte dessine pour elle.
- **En déplaçant un objet** qui a des dimensions vers un endroit qui a un intérieur, une boîte
  comprise, la fenêtre de déplacement dit **Ça rentre**, **Ça rentre tourné** (un quart de tour au
  sol : largeur et profondeur échangées), ou ce qui dépasse et de combien, dans le sens le plus
  proche : **Trop large de 4 cm et trop haut de 2 cm**. Kept ne couche jamais un objet sur le côté
  et n’empêche jamais le déplacement : une boîte souple se tasse, un couvercle s’enlève. Si une
  dimension manque, il ne dit rien.
- **Les pièces** n’ont pas de dimensions ici : la taille d’une pièce est son rectangle sur la
  [carte](/fr/users/location-map/#la-vraie-taille-dune-pièce).
- **Baies :** le matériel qui a des dimensions est comparé à la largeur et à la profondeur de la
  baie (sa hauteur, ce sont ses unités). L’ouverture d’une baie 19 pouces fait 450 mm, sauf si
  vous lui donnez un intérieur ; sa profondeur compte dès que vous l’indiquez. La page de la baie,
  **Le placer** et la page de l’objet disent **Trop profond de 5 cm** ; la position est quand même
  enregistrée, car un matériel profond peut dépasser à l’arrière.
- **Applis d’IA :** `add_thing` et `update_thing` prennent `size` (l’extérieur) et `inside`, et
  `update_place` prend `inside` et `outside`, chacun en `[largeur, profondeur, hauteur]` en
  millimètres, null pour en effacer un ; `get_thing` les renvoie ([Clients MCP](/fr/users/mcp-clients/#les-outils)).

## Sa position

La position d’un lieu permet à **Suggérer où je suis** de la capture de le choisir quand vous y
êtes ([Kept sur votre téléphone](/fr/users/phone-app/#lappareil-photo-la-galerie-et-le-scan)).

- **La définir :** **Paramètres du lieu → Général → Position**, pour les propriétaires et les
  administrateurs. **Utiliser ma position actuelle** lit une fois la position du téléphone (le
  navigateur demande d’abord) et remplit **Latitude** et **Longitude** ; ou saisissez-les en degrés,
  par exemple 30.0444 et 31.2357. Puis **Enregistrer**. **Retirer la position** l’efface. Personnel
  n’en a pas : il vous suit partout.
- **En HTTP simple**, les navigateurs refusent de donner la position : saisissez-la.
- **Ouvrir dans les cartes** ouvre OpenStreetMap à la position enregistrée, dans un nouvel onglet.
  C’est seulement alors que la position quitte Kept.
- **À quelle distance :** la capture propose un lieu quand le téléphone est à 150 m ou moins de sa
  position, le plus proche s’il y en a deux. 150 m couvrent une maison et son jardin plus l’erreur
  habituelle d’un téléphone en intérieur, tout en distinguant deux rues.
- **Qui la voit :** les propriétaires et les administrateurs, sur cette page ; et les téléphones de
  ceux qui ajoutent des objets ici, pour la suggestion. Les lecteurs et les liens de partage ne la
  reçoivent jamais. L’historique indique que la position a changé, qui l’a changée et quand, jamais
  où. Un export du lieu la contient, et importer cet export la rétablit.

## Masquer Personnel

Tout le monde possède un lieu **Personnel**. Si vous n'en avez aucune utilité, activez **Masquer Personnel** dans **Paramètres → Moi → Vos lieux**, et désactivez-le pour l'afficher à nouveau à tout moment. C'est votre propre préférence : personne d'autre ne remarque de changement.
- **Absent de :** les lieux dans le menu, Accueil, les listes, la recherche et leurs filtres. Un module ne suivant que Personnel (par exemple, Véhicules) quitte le menu avec celui-ci.
- **Immuable :** tout ce qu'il contient. Un lien vers Personnel ou vers un objet qu'il contient l'ouvre toujours. Masquer sert à ranger, pas à protéger : cela ne verrouille rien.
- **Les rappels vous parviennent toujours**, sous forme de notifications, dans le résumé et dans le flux du calendrier. Désactivez-les dans **Paramètres → Moi → Notifications**, où Personnel est toujours indiqué.
- **Capture** commence dans votre autre lieu, ou dans Personnel si vous ne pouvez ajouter aucun objet ailleurs.
- **Importer** propose les autres lieux que vous possédez ou administrez, ou Personnel s'il n'y en a aucun. Une importation antérieure s'ouvre toujours depuis Activité, où qu'elle ait été placée.
- **Garder disponible hors ligne** dans **Paramètres → Cet appareil** conserve la ligne de Personnel tant que sa copie est sur l'appareil, permettant ainsi de le désactiver.
- **Exporter mes données** transporte le premier autre lieu que vous possédez, et Personnel reste sur **Exporter un lieu**. Si vous ne possédez aucun autre lieu, il transporte Personnel.
- **Votre clé personnelle IA** paie également pour un lieu que vous possédez et utilisez seul, lorsque le compte de ce lieu n'a pas de clé propre. Il ne paie jamais pour un lieu partagé.
- **L'assistant** exclut Personnel, sauf si vous l'ouvrez depuis Personnel. **Connexions** (jetons personnels et applications connectées) conservent les lieux que vous leur avez donnés, visibles ou masqués.
Vous ne pouvez pas le masquer tant qu'il s'agit de votre seul lieu. S'il devient votre seul lieu ultérieurement (si vous partez, si vous êtes supprimé, si l'autre lieu est supprimé), il réapparaît alors tout seul, et se masque à nouveau lorsque vous en possédez un autre.

## Voir aussi
- [Utilisation quotidienne](/fr/users/everyday-use/) pour avoir une vue d'ensemble.
- [Tags](/fr/users/tags/) pour ce qu'est un objet outre son emplacement.
- [Partage d'un lieu](/fr/users/everyday-use/#partager-un-lieu) pour permettre à des personnes d'y accéder.
