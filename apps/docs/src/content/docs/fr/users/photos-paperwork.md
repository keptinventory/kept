---
title: Photos, reçus, manuels et garanties
description: Photos sur l'article et en plein écran, fichiers sous Documents, les modes de capture remplissent un reçu ou une étiquette, Courriel entrant, et comment les réclamations montrent ce qu'une garantie a économisé.
---

Photos sur l'article ; tout le reste va sous **Documents**, conservé en tant que fichier original :
**Ajouter un fichier**, puis dites ce que c'est (Reçu, Facture, Manuel, Garantie, Immatriculation, Justificatif,
Document). Un fichier que Kept ne peut pas encore prévisualiser est conservé quand même et marqué **Aperçu indisponible**.

Un reçu peut aussi aller sur l'**Achat** de l'article : il appartient alors à l'achat, et chaque
article acheté sur le même reçu l'affiche ([Articles](/fr/users/things/)). Sous **Documents**, il est
propre à l'article.

**Nommer un fichier** avec le crayon à côté : "Assurance 2026", "Carte d'immatriculation". Un document ou un
reçu garde son propre nom de fichier quand vous l'ajoutez ("Assurance 2026.pdf" est "Assurance 2026") ; une
photo ne le fait pas. La liste affiche le nom, avec son type en dessous, et la bibliothèque Documents le trouve
par son nom ; laissez le nom vide pour afficher à nouveau son type. Les membres nomment les fichiers qu'ils ont
ajoutés, les propriétaires et les administrateurs n'importe quel fichier. Les papiers d'une voiture, le bail d'un
logement et les manuels d'une pièce se nomment de la même façon.

- **Sur un téléphone ou une tablette :** **Prendre une photo**, sous la photo sur la page d'un
  objet, ouvre l'appareil photo. **Ajouter une photo** choisit parmi celles déjà sur l'appareil.
- **Déposer pour ajouter :** faites glisser des photos et des fichiers depuis votre ordinateur sur
  la page d'un objet. Pendant le glisser, la page indique où ils vont : les photos dans ses photos,
  comme **Ajouter une photo**, et tout autre fichier dans Documents comme Document qui garde son
  propre nom, comme **Ajouter un fichier**. Les mêmes limites et messages s'appliquent. Les
  propriétaires, administrateurs et membres le peuvent ; la page d'un lecteur n'accepte rien, et
  **Ajouter une photo** et **Ajouter un fichier** restent là pour le clavier.
- **Une photo en plein écran :** appuyez sur la photo en haut de la page de l'article, ou sur celle
  d'un brouillon dans la Réception. Elle s'ouvre adaptée à l'écran, la photo entière quelle que soit
  sa hauteur ou sa largeur. Balayez, utilisez les touches fléchées, ou **Photo précédente** et
  **Photo suivante** pour parcourir ses photos. **+** (Zoom avant) ou un double-clic affiche la
  photo à sa taille réelle, pour vous déplacer dans l'image ; **−** (Zoom arrière) l'adapte à
  nouveau à l'écran. Sur un téléphone, un pincement utilise le zoom propre au navigateur. **×**
  (Fermer), Échap ou Retour la ferme, et la page reste sur la photo à laquelle vous étiez. Une photo
  déjà sur la page s'ouvre aussi hors ligne.
- **La couverture et l'ordre :** **Modifier les photos**, sous la photo, liste les photos de l'objet
  dans leur ordre. La première est la **Couverture**, affichée dans les listes et en haut de la
  page. **Mettre en couverture** place une photo en premier ; faites glisser une photo sur une
  autre, ou utilisez les flèches à côté de chaque photo (**Avancer la photo 1**,
  **Reculer la photo 1** et ainsi de suite), pour changer l'ordre. La corbeille retire une
  photo, après confirmation ; le fichier lui-même reste jusqu'à sa purge. Quiconque peut modifier
  l'objet choisit l'ordre ; les membres retirent les photos qu'ils ont ajoutées, les propriétaires
  et administrateurs n'importe laquelle. Astuce : photographiez d'abord la plaque signalétique, pour
  que la capture la lise, puis mettez en couverture une photo de l'objet entier. Les jetons
  personnels ne modifient pas les photos ; c'est l'application qui le fait.
- **La couverture d'un emplacement :** les pièces, coins, meubles et compartiments prennent aussi
  des photos, et la première est la couverture de l'emplacement, sur sa page, sa tuile, dans la
  recherche et sur la carte. Sur la page de l'emplacement, **Ajouter une photo de couverture** (ou
  **Changer la couverture**) propose **Prendre une photo**, **Choisir une photo** ou l'une de ses
  photos ; **Modifier les photos** fonctionne comme pour un objet. Le `attach_link` d'une app d'IA
  pour la photo d'un emplacement ouvre ce panneau ; aucun outil n'envoie de fichier.
- **Modes de capture** (Objet, Reçu, Étiquette, Relevé) : avec l'IA connectée, un reçu remplit l'achat, une
  étiquette remplit la marque, le modèle et le numéro de série, et les valeurs suggérées attendent dans la
  **Réception** pour que vous les acceptiez. Les prix, les dates et les numéros de série ne sont jamais
  acceptés pour vous. Un reçu dans la **Réception** peut aussi être rejeté : ses photos et ce qui en a
  été lu sont supprimés, et cela ne peut pas être annulé. Un achat déjà confirmé reste tel quel, avec
  ses photos.
- **Courriel entrant** (Paramètres du lieu → Courriel entrant, propriétaires et administrateurs) : Kept
  vérifie un dossier d'une boîte mail que vous possédez déjà, via IMAP, toutes les 10 minutes. Les photos et les
  PDF de chaque message, ou son texte lorsqu'il n'en contient pas, deviennent un brouillon de reçu dans la
  **Réception**. Seul le courrier arrivé après votre connexion est lu, et rien n'est modifié dans la boîte mail :
  aucun message n'est marqué lu, déplacé ou supprimé. Filtrez les reçus dans un dossier tel que `Kept` ;
  **Seulement de ces expéditeurs** écarte le bruit, mais une adresse De peut être falsifiée, ce qui n'en fait pas
  un contrôle de sécurité. Un mot de passe erroné, ou la personne qui l'a connecté n'administrant plus
  le lieu, le désactive jusqu'à ce qu'il soit enregistré à nouveau.
- **Garanties** (Foyer et Complet) affichent une barre de couverture de l'achat à la date de fin. Une
  **réclamation** enregistre une réparation ou un remplacement, et une réclamation qui n'a rien coûté affiche
  "La garantie vous a fait économiser". Un [jeton personnel](/fr/users/mcp-clients/#créer-un-jeton-personnel) lit les garanties
  d'un objet (`GET /api/v1/things/{id}/warranties`), y compris celles à vie et celles terminées, avec les détails de
  chaque document mais jamais un lien vers son fichier. Un jeton qui peut modifier les objets ajoute une
  garantie (`POST` à la même adresse), et peut l'annuler pendant 7 jours tant que personne ne l'a
  modifiée ni ne lui a ajouté une réclamation ou un document. La modification, la suppression et les
  réclamations restent dans l'application.
- **Documents** dans le menu sont les documents propres au lieu (le bail, l'assurance habitation), et
  **Échéances proches** liste les articles, les documents et les garanties par date. Le texte des PDF est
  recherchable.

## Articles connexes

- [Photos de pièce](/fr/users/room-photos/) pour photographier une pièce entière afin que les articles puissent être
  repérés visuellement.
- [Rapports, assurances et réclamations](/fr/users/everyday-use/#rapports--linventaire-lassurance-et-les-réclamations)
  pour le volet assureur d'une réclamation.
- [Utilisation quotidienne](/fr/users/everyday-use/) pour la vue d'ensemble.
