---
title: Toutes les fonctionnalités
description: "Tout ce que fait Kept, en une liste : inventaire, la carte, étiquettes et scan, prêt, déménagement, rappels, véhicules, l'application téléphone, IA, intégrations et sauvegardes. Chacun renvoie à sa page."
---

Tout ce que fait Kept, avec la page qui l'explique. Certaines fonctionnalités appartiennent à un **module** :
un lieu les active dans **Paramètres du lieu → Ce que vous suivez**
([modules et préréglages](/fr/users/modules/)). Le module porte le nom de la fonctionnalité à laquelle il s'applique.

## Inventaire

- **[Lieux, pièces et boîtes](/fr/users/locations/)** : maisons, garages, unités de stockage ; des emplacements
  dans des emplacements. Déplacez une boîte et son contenu suit. Un arbre d'emplacements que vous pouvez déplier, replier ou garder à côté de la page dans une fenêtre plus étroite (jamais sur un téléphone), et qui garde sa place d'une page à l'autre. Faites-y glisser des objets sur un emplacement ou une boîte pour les déplacer, plusieurs à la fois avec Sélectionner. Les codes d'un emplacement mis à la corbeille sont libres tout de suite.
- **[Masquer Personnel](/fr/users/locations/#masquer-personnel)** : retirez votre lieu Personnel du
  menu, de l'accueil, des listes et de la recherche, et réaffichez-le à tout moment.
- **[La position d’un lieu](/fr/users/locations/#sa-position)** : depuis le téléphone ou
  saisie, pour que la capture propose le lieu où vous êtes.
- **[L’icône d’un lieu](/fr/users/locations/#son-icône)** : une pour chaque lieu, parmi les
  icônes des types, dans le menu, sur l’accueil et dans chaque liste. Sans icône, celle du type.
  Chaque emplacement peut aussi avoir la sienne.
- **[Meubles avec compartiments](/fr/users/locations/#mobilier-à-compartiments)** : une étagère cube ou
  une commode, chaque compartiment est un emplacement à part. Tournez-le sur le côté, changez sa disposition, fusionnez ou scindez
  des compartiments ; leurs étiquettes restent fonctionnelles. Vous pouvez aussi ajouter des compartiments à un emplacement que vous avez déjà. Vos modèles ont une image, un lien produit et des dimensions extérieures ; copiez-en un, ou laissez une application IA le créer.
- **[Baies](/fr/users/locations/#baies)** : une baie serveur en unités de rack (U), avec ce qui
  occupe chaque unité, sur sa page et sur la carte. Deux équipements dans une unité, ou au-delà du
  haut, sont refusés. Déplacez un équipement en le faisant glisser ou au clavier, mettez quelque chose sur des unités libres, et scannez ou cherchez l’adresse d’une unité, `RACK1-U12`. Par MCP, `move_thing` place un équipement sur une unité en le déplaçant.
- **[Dimensions](/fr/users/locations/#dimensions--est-ce-que-ça-rentre-)** : des dimensions sur les objets et les lieux, des
  compartiments dimensionnés d’après leur meuble, et une réponse claire quand vous déplacez quelque
  chose : **Ça rentre**, ou **Trop large de 4 cm**. Le matériel est comparé à sa baie ; la carte
  dessine les objets à leur taille.
- **[Objets](/fr/users/things/)** : types, champs personnalisés, quantités, état, une archive et une
  corbeille dont vous restaurez. **Détails** n'affiche que les champs qui ont une
  valeur ; qui peut modifier voit toujours **Taille**, pour l'ajouter.
- **[Notes en Markdown](/fr/users/things/#notes)** : titres, listes, tableaux et liens dans les notes
  d'un objet, avec **Aperçu** pendant la saisie ; le Markdown de Homebox arrive tel quel.
- **[Déplacer en scannant](/fr/users/everyday-use/#déplacer-des-objets)** : dans **Déplacer**, **Scannez une étiquette**
  lit l'étagère ou la boîte de destination ; le × de chaque champ lance une nouvelle recherche.
- **[Précédent et suivant](/fr/users/things/)** : sur la page d'un objet, parcourez les objets du
  même emplacement ou de la même boîte, aussi avec `[` et `]` ; **Enregistrer et passer au suivant** les
  modifie l'un après l'autre.
- **[Photos, reçus, manuels et garanties](/fr/users/photos-paperwork/)** : sur chaque objet, avec une
  bibliothèque de documents ; les fichiers gardent un nom que vous choisissez ; vous choisissez la photo de couverture et l'ordre. Module : Reçus et garanties, Documents.
- **[Déposer pour ajouter](/fr/users/photos-paperwork/)** : faites glisser photos et fichiers sur la page d'un objet ; les photos vont dans ses photos, les autres fichiers dans Documents.
- **[Achats](/fr/users/things/)** : quand et où un objet a été acheté, le prix, le total et la taxe du
  reçu, et ses reçus, modifiés depuis la page de l'objet. Une nouvelle boutique s'ajoute en la saisissant.
- **[Votre propre ordre](/fr/users/locations/)** : placez les emplacements d'un emplacement, et les étages d'un lieu, dans l'ordre que vous choisissez : faites-les glisser, ou utilisez les flèches haut et bas à côté de chacun. La carte empile les étages dans cet ordre.
- **[Photos de couverture des emplacements](/fr/users/locations/)** : une pièce, un meuble ou un
  compartiment affiche sa propre photo dans la grille, dans la recherche et sur la carte.
- **[Photos de pièce](/fr/users/room-photos/)** : photographiez une pièce, un placard ou une étagère ; Kept y recense
  ce qu'il y a sous forme de brouillons à confirmer. Nécessite un fournisseur d'IA.
- **[La vue tableur](/fr/users/spreadsheet/)** : beaucoup d'objets à la fois, modifiés dans un tableau.
- **[Recherche](/fr/users/search/)** : un bout de nom, un numéro de série, un texte de reçu ; où se trouve
  chaque résultat.
- **[Étiquettes](/fr/users/tags/)** : à travers les emplacements et les types ; la page d'un tag liste ses objets ou les montre en grille de photos.

## Trouver des objets

- **[La carte du lieu](/fr/users/location-map/)** : chaque lieu en 3D, avec les étages, les pièces à leur
  taille réelle (dès 50 cm), les meubles et leurs compartiments, et ce qu'ils contiennent. Part d'un
  plan si vous en avez un. Tailles en mètres ou en pieds et pouces. Parmi ses
  [formes](/fr/users/map-shapes/), un rayonnage dimensionné par sa largeur, sa profondeur, sa hauteur
  et ses tablettes, un îlot central dimensionné par sa largeur, sa profondeur et sa hauteur, un
  purificateur d’eau, un four, un lave-vaisselle, un canapé d’angle, une guitare, un aquarium et un aspirateur balai.
- **[Le graphe](/fr/users/graph/)** : les emplacements, boîtes et objets d'un lieu, en 2D ou en 3D.
- **[Identifiants courts et étiquettes](/fr/users/short-ids/)** : un identifiant court et un QR code sur
  chaque boîte ; scannez-en un pour l'ouvrir. Rouleaux pour étiqueteuse ou feuilles de bureau. Le code
  QR contient le lien ou **Le code seul**, un code QR plus petit pour les petites étiquettes, que lit le
  scanner de Kept. Vos propres modèles de planche, et l'étalonnage d'une imprimante avec une page de test. **Imprimer l’emplacement** se décoche pour les objets qui changent de place. Module : Étiquettes et QR codes.
- **[Imprimer vers un webhook](/fr/users/label-webhook/)** : **Imprimer** envoie les données d'une étiquette à une adresse que vous configurez, par exemple un script qui pilote votre imprimante, au lieu d'ouvrir la boîte de dialogue d'impression du navigateur. Une étiquette par impression. Module : Étiquettes et QR codes.
- **[Sessions de scan](/fr/users/scanning-sessions/)** : comptez une étagère, emballez une boîte,
  déplacez un tas, un scan après l'autre.
- **[Raccourcis du scanner](/fr/users/phone-app/)** : appui long sur l'icône de l'application
  installée pour **Scan** ou **Scan session**, droit dans le scanner.
- **[Comptages et inventaires](/fr/users/counts/)** : comptez un emplacement, voyez ce qui manque, comparez au
  dernier comptage. Un lieu qui ne compte pas les désactive.

## Le foyer

- **[Prêt et emprunt](/fr/users/lending/)** : qui a quoi et quand c'est à rendre, avec rappels et un
  message poli à copier. Les emprunteurs n'ont pas besoin de compte. Chaque objet montre qui l'a eu,
  dans l'ordre, comment il est revenu et qui l'a repris. Module : Prêt.
- **[Kits et remises](/fr/users/kits/)** : prêtez une boîte avec tout ce qu'elle contient ; chaque objet
  revient sur sa propre fiche. Un kit se souvient de ce qu'il doit contenir.
- **[Déménagement](/fr/users/moving/)** : des boîtes numérotées, une étiquette et une fiche de contenu
  pour chacune, suivies dans le camion, déballées par scan. Fonctionne hors ligne. Module : Déménagement.
- **[Rappels et notifications](/fr/users/reminders/)** : garanties, services, documents, prêts et stocks
  bas, dans l'application, par courriel, push, ntfy, Telegram, Discord, Slack et un flux calendrier. Les alertes d’administration parviennent à chaque administrateur d’instance sur les canaux qu’il choisit. Module : Rappels.
- **Consommables** : un minimum par objet ; vous êtes prévenu quand le stock est bas. Module :
  Consommables.
- **[Véhicules et machines](/fr/users/vehicles/)** : relevés, entretiens, carburant et coûts
  d'utilisation. Compteurs kilométriques en km ou mi, avec Changer d’unité pour changer le nom ou
  convertir les relevés. Une application d’IA enregistre aussi un plein : la station, quand il a eu lieu, un plein oublié et une note ([`log_fuel`](/fr/users/mcp-clients/#les-outils)). Module : Véhicules, Carburant.
- **Mots de passe et codes** : des champs secrets, masqués jusqu'à ce qu'une personne autorisée en
  révèle un, et journalisés. Module : Mots de passe et codes.
- **[Rapports d'état](/fr/users/condition-reports/)** : entrée et sortie, pièce par pièce, avec photos.
- **[Rapports, assurance et sinistres](/fr/users/reports/)** : l'inventaire en PDF, un rapport d'assurance,
  un dossier de sinistre.
- **[Analyses](/fr/users/insights/)** : dépenses par année et valeur par emplacement, chaque devise séparément.
  Module : Argent et dépenses.

## Personnes

- **[Partager un lieu](/fr/users/sharing/)** : invitez des personnes avec un rôle (administrateur,
  membre, lecteur) et une date de fin facultative ; des comptes gérés pour les personnes sans courriel ;
  des liens de partage en lecture seule pour qui n'a pas de compte.
- **[Connexion et sécurité](/fr/users/sign-in-security/)** : passkeys et connexion à deux facteurs ; sur un
  réseau domestique en http simple, [connexions tant que l'administrateur le détermine](/fr/install/home-network/#rester-sur-votre-réseau) ;
  un seul Kept sur [plusieurs adresses](/fr/install/home-network/#plusieurs-adresses), comme un nom de
  réseau local et un nom Tailscale.
- **Langues** : allemand, anglais, arabe (de droite à gauche), chinois simplifié, espagnol, français, italien, polonais,
  ukrainien et vietnamien ; tapez pour trouver le vôtre dans le sélecteur, et choisissez une région
  indépendante de la langue pour les dates, les nombres et les montants (l’anglais avec
  `10.11.2026` et `1.234,50` pour l’Allemagne), enregistrée sur votre compte pour que les e-mails,
  les rappels et les PDF la suivent ; ou choisissez un format de date. Les montants et les autres nombres sont lus
  comme votre région les écrit. Les [PDF](/fr/users/reports/), les dossiers de sinistre et la copie lisible sortent dans votre langue. La documentation pour les utilisateurs, l'administration et l'installation existe aussi dans toutes ces langues.

## Sur votre téléphone

- **[Kept sur votre téléphone](/fr/users/phone-app/)** : s'installe depuis le navigateur ; capture, scan
  et recherche sans signal, synchronisés plus tard.
- **[Un scanner qui redémarre](/fr/users/troubleshooting/#une-étiquette-ne-se-scanne-pas)** : s'il
  ne démarre pas, **Réessayer** relance la caméra et le scanner, sans fermer l'appli. Les fenêtres
  restent au-dessus du clavier du téléphone.
- **[Choisir la caméra arrière](/fr/users/short-ids/#scanner)** : sur un téléphone avec plusieurs
  caméras arrière, **Changer de caméra** dans Scanner passe à la suivante, et le téléphone retient
  votre choix.

- Inscrivez des liens permanents sur des tags NFC avec un raccourci iPhone.

## IA, en option

- **[Fournisseurs d'IA](/fr/users/ai-providers/)** : votre propre fournisseur ou aucun : OpenAI, Anthropic,
  Google, OpenRouter, Groq, ou un serveur local comme [Ollama](/fr/admin/ollama/). La capture rédige un
  objet à partir d'une photo ; vous le confirmez. Le temps que Kept attend une réponse se règle par
  fournisseur, pour un modèle local lent.
- **L'assistant** : posez la question en mots simples ; les modifications attendent votre accord.
- **[Claude et autres applications d'IA](/fr/users/mcp-clients/)** : un serveur MCP à `/mcp` ; une
  application connectée reste connectée jusqu'à ce que vous la révoquiez. Un
  [jeton personnel](/fr/users/mcp-clients/#créer-un-jeton-personnel) lit et ajoute aussi garanties,
  vendeurs et tags, lie des objets entre eux, ajoute et modifie des échéances, et change le cycle de vie d'un objet, comme le fait l'outil
  `change_lifecycle`. Une application connectée peut aussi ajouter des objets comme brouillons qui attendent dans la Réception que vous les acceptiez, comme des achats lus dans vos e-mails. Module : Connecter ChatGPT ou Claude.

## Fonctionne avec

- **[Home Assistant](/fr/users/home-assistant/)** : Kept comme application Home Assistant, et une
  intégration pour les tableaux de bord, les automatisations et le calendrier.
- **[Paperless-ngx](/fr/users/paperless/)** : relier des documents plutôt que de les copier ; le début
  d'un mot en trouve un dans **Lier depuis Paperless**. Une [importation Homebox](/fr/users/import-export/)
  prend les titres de ses liens depuis Paperless.
- **[Tableaux de bord](/fr/users/dashboards/)** et **[webhooks](/fr/users/webhooks/)** : un résumé pour vos
  propres tableaux de bord ; des événements envoyés à vos propres services.
- **[Import et export](/fr/users/import-export/)** : depuis Homebox, un tableur (CSV) ou un autre Kept ;
  l'historique d'un véhicule depuis LubeLogger ; des exports complets. Les codes qu'une importation Homebox a conservés se retirent d'un coup.

## L'exploitation

- **[Installer Kept](/fr/install/)** : choisissez comment vous faites tourner Kept (Docker Compose,
  Kubernetes, depuis les sources ou Home Assistant) et suivez ses étapes sur une seule page.
- **[Sauvegardes](/fr/admin/backups/)** : quotidiennes, chiffrées, vers un répertoire, S3 ou SFTP,
  chacune avec une copie qui [s'ouvre sans Kept](/fr/admin/read-with-restic/) ; configurées et testées dans
  Administration → Sauvegardes. Un compartiment ou SFTP n'a besoin de rien d'autre dès que Docker Compose
  utilise le `compose.yaml` de 1.14.9 ([mises à niveau](/fr/admin/upgrades/)) ; un répertoire doit toujours être
  [monté](/fr/admin/backups/#une-cible-répertoire) dans le conteneur.
- **[Ce qu'il faut](/fr/install/hardware/)** : un conteneur et Postgres ; testé avec 1 Go de RAM et un
  cœur de CPU.
- **[Modèle de sécurité](/fr/admin/security-model/)** : aucune télémétrie ; rien ne quitte le serveur
  sauf si vous l'activez.
- **[Nouveautés](/fr/users/first-run/#7-faire-la-visite)** : après une mise à jour, la version d’où
  vous venez, les points forts de la version et les versions sautées, repliées en dessous.
