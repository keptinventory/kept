---
title: Usage au quotidien
description: Accueil, emplacements et boîtes, la vue tableau, les objets et étiquettes, les documents, la recherche, le déplacement des objets, les véhicules, les rappels, le partage et le rapport d'assurance.
---

Kept répond à trois questions sur tout ce que vous possédez : où c'est, quels documents ça a et
ce dont c'est a besoin ensuite. Cette page présente les écrans qui font cela. Ceux que vous voyez
dépend de votre rôle et de ce que suit chaque lieu
([préréglages et rôles](/fr/users/first-run/#3-créez-votre-premier-foyer)). Pour les essayer avant
l'installation, [essayer Kept](/fr/try/kept/) avec un foyer exemple dans votre navigateur.

## Accueil

Détails complets : [accueil](/fr/users/home/).

L'accueil, c'est d'abord ce qui vous attend, puis où sont les objets. Sur téléphone, c'est une
seule colonne dans cet ordre ; sur ordinateur, les lieux et l'activité récente sont à gauche,
les raccourcis et les statistiques à droite.

## Lieux, pièces et boîtes

Détails complets : [lieux, pièces et boîtes](/fr/users/locations/).

Tout est dans une arborescence : un **lieu** (Maison, Garage, un box de stockage) contient des
**pièces et endroits** (« pièce ou endroit » est le mot de Kept pour tout emplacement), qui
contiennent des **objets**. Un objet peut être une **boîte ou contenant** qui contient d'autres
objets, aussi profondément que vous voulez. Chaque lieu a aussi **Sans emplacement**, pour les
objets qui n'ont pas encore de place.

## La vue tableau

Détails complets : [la vue tableau](/fr/users/spreadsheet/).

Sur ordinateur (fenêtre de 1024 pixels ou plus), le **Tableau** d'un lieu affiche chaque objet
comme une ligne, pour ranger beaucoup d'objets à la fois. Les téléphones conservent les listes.

## Objets

Détails complets : [objets](/fr/users/things/).

La page d'un objet présente ses photos, son nom et son **ID**, son chemin complet, et les
sections pour ce qu'il suit : **Détails**, **Documents et garanties**, **Valeur**, **Compteurs**,
**Prêts**, **Réclamations**, **Liens**, **Échéances** et **Historique**. Les sections dont le
module est désactivé dans le lieu ne s'affichent pas.

## La capture et la Réception

**Capture**, l'onglet du milieu sur un téléphone, enregistre un objet à partir de sa photo, à
l'emplacement qu'indique la puce en haut. Enregistré sans nom, il commence en brouillon et attend
dans la Réception ; avec un fournisseur d'IA, Kept le nomme à partir de la photo. Une capture que
vous avez nommée est enregistrée telle quelle, et les valeurs que l'IA lit pour elle attendent dans
la Réception comme suggestions.

### Ce que veut dire Brouillon

Un objet capturé sans nom est marqué **Brouillon** : enregistré, à son emplacement, avec sa photo
et son ID court, mais pas encore accepté. Tant qu'il n'est pas accepté, il attend dans la **Réception**,
les totaux de l'**Accueil** et des **Statistiques** l'ignorent, et la recherche le liste avec le
filtre **Brouillon**. Le modifier sur sa propre page ne le termine pas ; c'est la Réception qui le
fait.

### Terminer une capture dans la Réception

1. **Ouvrez la Réception** : l'onglet après **Capture** sur un téléphone, ou **Réception** dans la
   barre latérale. **Brouillons** n'affiche que les captures qui y attendent.
2. **Choisissez-le.** Sur un ordinateur, choisissez-le dans la liste et il s'ouvre à côté. Sur un
   téléphone, chaque capture est une carte de la liste. Sur un ordinateur, la photo d'un brouillon
   s'affiche en grand ; touchez-la, là ou sur un téléphone, pour la voir en plein écran.
3. **Vérifiez ses champs.** Un brouillon sans nom s'affiche comme **Objet sans nom** :
   **Modifier**, tapez le nom, puis **Enregistrer**. Les valeurs que l'IA a lues sans les remplir
   attendent comme suggestions : **Confirmer** ou **Refuser**, une par une. **Déplacer** et
   **Définir le type** corrigent son emplacement et son type ; sur un téléphone, ceux-ci et
   **Rejeter** sont sous **Plus**.
4. **Accepter** ou **Rejeter**. **Accepter** le termine, une fois qu'il a un nom et que chaque
   suggestion est confirmée ou refusée ; **Enregistrer** après **Modifier** le termine aussi.
   **Rejeter** l'envoie à la corbeille avec ses photos, où il peut être restauré pendant 30 jours.

Pour en terminer plusieurs à la fois, cochez-les, puis **Accepter les noms**. Les brouillons sans
nom, ou avec des valeurs à confirmer, restent à vérifier.

### Brouillons d'une application connectée

Une [application connectée](/fr/users/mcp-clients/), comme un assistant qui lit vos e-mails d'achat, peut ajouter des
objets comme brouillons avec `draft_thing` au lieu de les ajouter tout de suite. Chacun attend dans
la Réception comme une capture, avec une ligne indiquant quelle connexion l'a ajouté, et la
boutique, la date, le prix et les notes qu'elle a lus. Vérifiez-les, puis **Accepter** pour ajouter
l'objet avec son achat, ou **Rejeter**. Tant que vous n'avez pas accepté, son achat n'est pas
compté dans **Statistiques**. La carte liste aussi les autres champs qu'elle a remplis, comme la quantité, la taille, l'expiration ou les tags, et renvoie à la page de l'objet pour les champs propres à son type. Une garantie, un prêt ou une échéance ajoutés à un brouillon n'apparaissent pas comme dus et n'envoient aucun rappel tant que vous ne l'avez pas accepté. Ce qu'une application a écrit s'affiche comme du texte, exactement
comme elle l'a écrit.

## ID courts et étiquettes

Détails complets : [ID courts et étiquettes](/fr/users/short-ids/).

Quand un nouvel objet arrive sur le serveur, il reçoit un ID court : six lettres et chiffres,
comme `7KQ-4MZ`, jamais réutilisé. En attendant, il affiche **ID en attente**. Une étiquette
porte l'ID sous forme de texte et, sur tous les supports sauf le ruban étroit des étiqueteuses,
sous forme de QR code qui ouvre l'objet. Une étiquette garde son code pour de bon, donc une
étiquette perdue se réimprime avec le même.

## Photos, reçus, manuels et garanties

Détails complets : [photos, reçus, manuels et garanties](/fr/users/photos-paperwork/).

Les photos vont sur l'objet ; tout le reste va sous **Documents**, conservé comme fichier
d'origine : **Ajouter un fichier**, puis indiquez ce que c'est (Reçu, Facture, Manuel, Garantie,
Enregistrement, Preuve, Document). Un fichier que Kept ne peut pas encore afficher est quand
même conservé et marqué **Aperçu indisponible**.

## Recherche

Détails complets : [recherche](/fr/users/search/).

**Rechercher** trouve les objets par nom, marque, numéro de série, ID, emplacement, ou les mots que
l'IA a ajoutés comme alias, et regroupe les résultats en objets, emplacements, personnes, magasins et
documents (avec un extrait du texte du reçu). Les filtres affinent par lieu, emplacement, type,
étiquette et état ; **Recherches enregistrées** garde un jeu de filtres pour vous ou pour un lieu
entier. Sur ordinateur, ⌘K ou Ctrl+K ouvre la même recherche depuis n'importe où.

## Déplacer des objets

- **Déplacer** sur un objet choisit le nouvel emplacement ou la nouvelle boîte. Un déplacement
  vers un autre lieu auquel vous appartenez avertit ceux qui risquent de perdre l'objet de vue.
- **Déplacer** sur un objet, ou sur plusieurs avec **Sélectionner**, propose toutes les boîtes, y compris une boîte dans une autre. Dans un lieu de plus de 2 000 boîtes, il indique **Toutes les boîtes ne sont pas affichées. Recherchez par nom pour trouver les autres.** La liste est l'arborescence du lieu, chaque boîte sous son emplacement ; dès que vous tapez, chaque résultat indique où il se trouve.
- Dans **Déplacer**, le × de **Lieu** ou de **Pièce, endroit ou boîte** vide le champ et ouvre sa liste : il suffit de taper pour chercher le nouveau ; vider **Lieu** vide aussi **Pièce, endroit ou boîte**. **Scannez une étiquette**, juste à côté, lit l'étiquette d'un emplacement ou d'une boîte, et **Déplacer ici** est prêt : scannez la boîte, **Déplacer**, scannez l'étagère, **Déplacer ici**. Une étiquette d'un autre lieu est refusée tant que vous n'avez pas choisi ce lieu ou vidé **Lieu**.
- **Le plateau** : **Prendre** plusieurs objets (depuis leur menu, ou par scan), puis ouvrir la
  destination et **Déplacer ici**, ou **Scanner la destination**. Le plateau reste avec vous
  hors ligne.
- **Vérifier une boîte** sur une boîte : cochez ce qui s'y trouve (avec un compte pour « 4
  trouvés sur 6 »), ajoutez **Trouvé autre chose**, et tout ce qui reste non coché devient *pas
  ici*.
- **Marquer comme vu** et **Pas ici** gardent la « dernière vue » honnête, donc un objet que
  personne n'a vu depuis un moment apparaît sur l'accueil.
- **Déménagement** : emballez dans des boîtes numérotées, suivez-les dans le camion, puis
  scannez chacune à l'autre bout pour la déballer dans sa pièce
  ([déménagement](/fr/users/moving/)).

## Véhicules et machines

Tout objet dont le type est mesuré (une voiture, un groupe électrogène, une chaudière) a des
**Compteurs** : enregistrez un relevé, un entretien, programmez des échéances par date ou par
relevé, et notez le carburant. **Véhicules** (Foyer et Complet) regroupe les véhicules en
un seul endroit, chacun avec des onglets pour l'aperçu, les relevés, les entretiens, les
documents, les coûts et, en Complet, le carburant.

Détails complets : [véhicules et machines](/fr/users/vehicles/).

## Rappels et notifications

Kept vous rappelle les échéances dues, les garanties qui expirent, les dates limites
d'enregistrement, les documents et objets qui expirent, les prêts en retard, les compteurs non
relevés récemment, le stock bas, les membres qui arrivent et partent, et les plafonds de dépenses
IA. L'accueil **À traiter** montre ce qui est dû ou en retard ; la cloche ouvre le centre de
notifications, où **Terminer**, **Reporter**, **Renouveler** et **Marquer comme rendu** agissent
sur place. **Paramètres → Moi → Notifications** choisit ce qui vous parvient et comment, y
compris un résumé quotidien, des heures calmes et un lien privé de flux de calendrier.

Détails complets : [rappels et notifications](/fr/users/reminders/).

## Partager un lieu

Un lieu se partage en invitant des personnes, chacune avec un rôle et une date de fin
facultative ([invitations et rôles](/fr/users/first-run/#5-inviter-des-personnes)). Les propriétaires et
administrateurs gèrent la page **Membres** dans les paramètres du lieu ; tout le monde sauf le
propriétaire peut **Quitter ce lieu**. Votre lieu personnel n'est jamais partagé. **Liens de
partage** montrent à quelqu'un sans compte ce qu'il y a dans une boîte, un emplacement ou une
recherche, en lecture seule.

Détails complets : [partager un lieu](/fr/users/sharing/).

## Rapports : l'inventaire, l'assurance et les réclamations

Un lieu imprime trois documents : le PDF de l'inventaire, un rapport d'assurance avec les
totaux, et un dossier de réclamation pour un incident.

Détails complets : [rapports, assurance et réclamations](/fr/users/reports/).

## États des lieux (location)

Détails complets : [états des lieux](/fr/users/condition-reports/).

**États des lieux** sur la page d'un lieu enregistrent l'état d'une maison louée à votre arrivée
et à votre départ, pour un litige de dépôt de garantie.

## Statistiques

Détails complets : [statistiques](/fr/users/insights/).

**Statistiques** (dans la barre latérale et sous Plus sur téléphone) affiche, sur vos lieux avec
Money activé, ou pour un lieu choisi avec la puce **Lieu** :
