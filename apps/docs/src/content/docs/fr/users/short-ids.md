---
title: Identifiants courts et étiquettes
description: Identifiants de six caractères, impression d’étiquettes sur feuilles, rouleaux et ruban d’étiqueteuse, ce que le scanner fait de chaque code lu, lire un code sans QR code, et quel code Kept conserve où.
---

Quand un nouvel objet parvient au serveur, il reçoit un identifiant court : six lettres et chiffres, comme `7KQ-4MZ`,
jamais réutilisé. Jusqu’à là, il affiche **ID en attente**. Une étiquette porte l’identifiant en texte et, sur tous les
supports sauf le ruban étroit d’étiqueteuse, dans un QR code qui ouvre l’objet. Une étiquette garde son code pour
toujours, donc un exemplaire perdu se réimprime avec le même.

Les listes, les résultats de recherche et la palette ⌘K affichent un objet par son nom. Son code s’y affiche comme du ruban
d’étiquette ambré seulement lorsqu’il a une étiquette imprimée : une étiquette confirmée avec **Bien imprimé ?**, ou une
étiquette vierge qui lui est attribuée. La feuille de contenu d’une boîte de déménagement compte aussi, une fois confirmée
de la même façon ([Déménagement](/fr/users/moving/)). L’ambré signifie « celui-ci est étiqueté ». Sur sa propre page, un objet
ou un emplacement sans étiquette imprimée affiche son code petit et gris, après le reste ; s’il a une étiquette, il affiche le
ruban. Un objet avec plusieurs étiquettes (une étiquette vierge qui lui a été attribuée, par exemple) affiche le code de la
dernière imprimée. La recherche et le scanner trouvent un objet avec n’importe lequel de ses codes.

## Impression

**Impression** (**Étiquettes** dans le menu, ou **Étiquette** sur un objet) : choisissez ce qu’il faut imprimer (une
sélection, **Étiqueter tout ce qui n'a pas d'étiquette imprimée** dans un lieu ou un emplacement, ou une feuille vierge),
choisissez le **support d’étiquettes**, choisissez où commencer sur une feuille partiellement utilisée, et imprimez depuis
le navigateur. **L’aperçu de la feuille** est l’impression elle-même, en plus petit : les mêmes
QR codes, noms et emplacements, répartis sur les mêmes lignes. Un nom n’est jamais raccourci : un long nom passe à la ligne et sa
taille d’écriture diminue, et s’il ne tient toujours pas, il est listé avant l’impression, avec un lien pour le renommer.
La page est réglée sur le papier de la feuille sans marges, donc les réglages par défaut de la boîte de dialogue d’impression
(échelle 100 %) placent chaque étiquette dans sa cellule.

Les supports d’étiquettes (avec **Unités** sur **Impérial** dans Paramètres → Moi → Affichage, le sélecteur affiche ces tailles en pouces, à deux décimales : les étiquettes de la feuille Letter font 2,63 × 1 po ; l’impression est la même dans les deux cas) :

| Support | Taille | Chaque étiquette |
|---|---|---|
| Feuille A4, 24 étiquettes | 70 × 37 mm, 3 × 8 | QR code, identifiant court, nom et emplacement |
| Feuille A4, 65 étiquettes | 38 × 21 mm, 5 × 13 | QR code et identifiant court |
| Feuille Letter, 30 étiquettes (modèle Avery 5160) | 67 × 25 mm, 3 × 10 | QR code, identifiant court, nom et emplacement |
| Rouleaux pour imprimante d’étiquettes | 50 × 30, 40 × 30 et 62 × 29 mm | QR code, identifiant court, nom et emplacement |
| Ruban d’étiqueteuse, 9 et 12 mm (Brother TZe et équivalents) | 40 et 50 mm de long | Identifiant court en gros, et le nom. Pas de QR code |
| Ruban d’étiqueteuse, 18 et 24 mm | 50 et 60 mm de long | QR code, identifiant court en gros, et le nom |

Les rouleaux et le ruban impriment une étiquette par page, à la taille de l’étiquette : dans la boîte de dialogue
d’impression, choisissez votre imprimante d’étiquettes et cette taille. Pour une application d’étiqueteuse qui prend des
images, **Partager en images** fait un PNG par étiquette. Le ruban étroit n’a pas la place pour un QR code lisible, donc il
porte l’identifiant court en gros à la place : le scanner le lit dans le texte ([Lire un code sans QR
code](#scanner-un-code-sans-qr-code)).

Un lieu peut envoyer chaque étiquette à un service qui vous appartient, au lieu de la boîte de dialogue d'impression du navigateur : voir [Webhook d’étiquettes](/fr/users/label-webhook/).

**Le code QR contient**, sous le support d’étiquettes pour les supports avec code QR : **Le lien** (par défaut), que l’appareil photo de n’importe quel téléphone ouvre, ou **Le code seul** : l’identifiant court seul, un code QR bien plus petit, plus facile à imprimer et à scanner sur de petites étiquettes. Seul le scanner de Kept lit une étiquette avec le code seul ; l’appareil photo d’un téléphone n’affiche que le texte. Les étiquettes des deux sortes continuent de fonctionner, et le choix est retenu sur ce navigateur, comme le support.

**Imprimer l’emplacement**, coché par défaut : l’emplacement sous le nom de chaque étiquette, par exemple « Garage › Étagère 2 ». Décochez-le pour les objets qui changent de place, pour qu’aucune étiquette n’affiche un ancien emplacement : le nom prend la place libérée, et scanner l’étiquette montre où se trouve l’objet maintenant. Le choix est retenu sur ce navigateur, comme le support, et la vue d’impression a la même case : vous pouvez le changer en réimprimant un lot ou en l’ouvrant dans un autre navigateur. Les étiquettes déjà imprimées ne changent pas. Un [webhook d’étiquettes](/fr/users/label-webhook/) envoie toujours l’emplacement, quoi qu’indique **Imprimer l’emplacement** ; c’est le modèle du destinataire qui décide de l’imprimer ou non.

### Vos propres planches

Une planche absente de la liste reçoit son propre modèle : Paramètres → Compte → **Étiquettes** →
**Nouveau modèle de planche** (ou **Vos planches et imprimantes** sous le support). Saisissez la
taille de la page, les colonnes et rangées, la largeur et la hauteur de l'étiquette, les espaces
horizontal et vertical et les quatre marges, d'après l'emballage ou le modèle du fabricant ;
**Partir de** les remplit avec les mesures d'une planche intégrée à ajuster. Gauche et droite sont
les côtés du papier lui-même, dans toutes les langues. Les mesures suivent les **Unités** : mm ou
pouces.

Les mesures en disent plus qu'une mise en page n'en demande (marge de gauche + étiquettes +
espaces + marge de droite font la largeur de la page) : Kept vérifie pendant la saisie qu'elles
tombent juste et dit de combien elles s'en écartent, en largeur ou en hauteur. Il ne change jamais
une mesure pour que tout tienne. Les fabricants arrondissent leurs mesures, donc un demi-millimètre
par axe passe. L'**Aperçu** à côté du formulaire dessine la page et ses étiquettes d'après les
mêmes mesures. Une planche contient au plus 200 étiquettes.

Les modèles enregistrés apparaissent dans le choix du support à côté des supports intégrés, dans
tous les lieux du compte. **Copier** part d'un modèle pour en créer un nouveau. Ce qu'une étiquette
porte dépend de sa taille : sous 15 mm de côté, l'ID court seul, comme sur un ruban étroit, car un
QR code aussi petit ne se lirait pas ; sous 25 mm de haut ou 45 mm de large, le QR code et l'ID
court ; plus grande, aussi le nom et l'emplacement. Propriétaires, administrateurs et membres créent
et modifient les modèles ; propriétaires et administrateurs les suppriment. Un lot fait sur un
modèle supprimé depuis se réimprime sur la planche par défaut, et la page d'impression le signale.

### Étalonnage de l'imprimante

Certaines imprimantes entraînent le papier un peu de travers, et chaque étiquette tombe à un ou
deux millimètres de sa case. Une **imprimante** (Paramètres → Compte → **Étiquettes** →
**Nouvelle imprimante**) garde la correction : **Décaler en largeur** et **Décaler en hauteur** en
mm (plus la valeur est grande, plus l'impression va à droite ou en bas) et, seulement si besoin,
**Échelle en largeur** et **Échelle en hauteur** en pourcentage. Elle appartient à l'imprimante,
pas à la planche : choisissez-la sous **Imprimante** sur la page d'impression, et elle décale
chaque planche imprimée avec. Le choix est mémorisé dans ce navigateur.

Pour trouver les mesures, **Imprimer une page de test** sur du papier ordinaire à l'échelle 100 % :
elle trace le contour de chaque case et une croix en son centre, avec une règle de 100 mm en
largeur et une en hauteur. Posez-la sur la planche d'étiquettes devant une lumière et regardez
l'écart entre les croix et le centre des étiquettes : si elles sortent 1 mm trop à droite,
saisissez −1 mm en largeur. Si la règle de 100 mm mesure 99 mm, saisissez 101 %. Réimprimez la page
de test pour vérifier.

### Après l'impression

Ensuite, **Bien imprimé ?** demande des nouvelles du lot que vous venez d’imprimer et l’enregistre ; à partir de là, ces
objets et emplacements affichent le ruban ambré. **Lots récents** montre ce que contient chacun, quand et où il a été fait et s’il
a été imprimé ; un lot non confirmé peut y être marqué **Bien imprimée** ou **Pas imprimée**, et se réimprime avec les mêmes
codes. Réimprimer les mêmes objets pendant que leur feuille n’est pas confirmée propose cette feuille au lieu d’une nouvelle.
Les objets dont l’identifiant est encore en attente ne peuvent pas encore être imprimés.

## Scanner

**Scanner** depuis Accueil et Recherche ouvre la caméra. Sur un téléphone avec plusieurs caméras arrière, **Changer de caméra** (le bouton caméra sur le côté de l'image) passe à la suivante. Si une petite étiquette reste floue, essayez-en une autre. Le téléphone retient votre choix, et les [sessions de scan](/fr/users/scanning-sessions/) l'utilisent aussi.

| Vous scannez | Kept |
|---|---|
| Une étiquette Kept pour un objet que vous voyez | L’ouvre et le marque vu à l’instant |
| Un code Kept imprimé sans QR code (ruban étroit) | L’ouvre, lu dans le texte, ou demande **Est-ce bien le code ?** d’abord quand la lecture n’est pas nette ([ci-dessous](#scanner-un-code-sans-qr-code)) |
| Une étiquette vierge | Propose **Nouvelle boîte ici**, **L’attacher à un objet existant** ou **L’attacher à un lieu existant** (une pièce, une étagère ou un endroit) |
| Un code-barres de produit | Propose de l’ajouter comme nouvel objet ; avec la recherche de codes-barres activée par l’administrateur, il est nommé à partir d’Open Food Facts, Open Products Facts ou Open Beauty Facts |
| Un numéro de série ou un marqueur d’actif qu’un objet a | Ouvre cet objet |
| Un code-barres qu’un objet a | Ouvre cet objet ; s’il y en a plusieurs, demande lequel |
| Un code que rien n’a encore | Nomme son type et propose de l’ajouter comme nouvel objet, en gardant le code comme code-barres ou comme numéro de série |
| Une étiquette Homebox, après un [import Homebox](/fr/users/import-export/) | Ouvre l’objet importé |
| Tout le reste | Dit que ce n’est pas une étiquette Kept |

Une étiquette attribuée à un emplacement s’y affiche comme du ruban ambré, comme une imprimée pour lui. L’attribution fonctionne
hors connexion : elle attend sur le téléphone jusqu’à la synchronisation, et si un autre téléphone a attribué la même
étiquette en premier, on vous dit ce qui l’a. Les membres, administrateurs et propriétaires peuvent attribuer ; les lecteurs
ne le peuvent pas.

Pour étiqueter un emplacement sur lequel vous avez déjà collé une étiquette vierge, ouvrez l’emplacement et choisissez **Ajouter un code
d’étiquette** (sous Gérer) : le scanner s’ouvre, et l’étiquette vierge que vous scannez propose d’abord cet emplacement.

Une étiquette reste avec ce sur quoi elle est collée. Quand les [compartiments sont fusionnés](/fr/users/locations/#fusionner-et-diviser-les-compartiments), les étiquettes de ceux qui disparaissent dans la fusion ouvrent le compartiment fusionné ; une division redonne son étiquette à chacun. Quand un meuble est [tourné](/fr/users/locations/#retourner-le-mobilier), chaque compartiment garde son étiquette, qu’il soit renuméroté ou non.

Les codes que Kept lit, et où un nouvel objet les conserve :

| Code | En général sur | Kept le conserve comme |
|---|---|---|
| QR code | Étiquettes Kept, étiquettes Homebox | L’étiquette |
| EAN-13, EAN-8, UPC-A, UPC-E | Produits | Code-barres |
| Code 128, Codabar | Étiquettes de magasin, d’actifs et de bibliothèque | Code-barres |
| ITF-14 | Cartons | Code-barres, quand son chiffre de contrôle est correct ; sinon vous choisissez |
| Code 39, Code 93 | Marqueurs d’actifs, autocollants informatiques | Numéro de série, ou code-barres si vous le choisissez |
| Data Matrix | Électronique, chargeurs, pièces | Un code GS1 : son GTIN comme code-barres et son numéro de série comme numéro de série. Texte brut : vous choisissez |
| PDF417, Aztec | Étiquettes d’expédition, cartes de garantie, billets | Vous choisissez ; le texte trop long pour l’un ou l’autre champ (64 caractères pour un code-barres, 100 pour un numéro de série) n’est pas conservé |

Une étiquette Kept l’emporte dans tous ces cas. Un numéro de série correspond exactement à ce qui a été stocké, et seulement en
ligne : la copie hors connexion du téléphone ne contient aucun numéro de série. Les codes GS1 saisis avec des parenthèses, comme
`(01)04006381333931(21)K7Q2X9`, sont lus de la même façon.

Une étiquette usée, ou pas de caméra : **Saisir le code**. La caméra Capture reconnaît aussi les étiquettes Kept, et propose
d’ouvrir cette boîte ou d’y capturer.

### Scanner un code sans QR code

Une étiquette sans QR code (ruban étroit) se scanne par son identifiant court imprimé. Pointez **Scanner** vers le code, pour
qu’il remplisse environ un tiers de la largeur de la caméra, et restez immobile un moment : Kept lit les six caractères dans
le texte et ouvre l’objet, comme il le ferait à partir d’un QR code, et un message indique quel code il a lu.

- **Sur le téléphone, même hors connexion.** La lecture se fait sur le téléphone ; la photo n’est envoyée nulle part. Cela fonctionne sans connexion pour tout ce qui est dans la copie du téléphone.
- **Jamais le mauvais objet.** Kept n’ouvre un code que lorsqu’il a lu chaque caractère clairement, deux fois de suite, et que le code est l’un des vôtres. Quand il n’est pas sûr, il montre le code lu et ce qu’il ouvre, et demande **Est-ce bien le code ?** avant de l’ouvrir. Un code qui ne correspond à aucune de vos étiquettes n’ouvre rien : **Scanner à nouveau**, ou **Saisir le code**.
- **Seulement l’impression de Kept.** Il lit l’identifiant court tel que Kept l’imprime, avec son propre caractère. Un code saisi à la main dans une étiqueteuse, avec le caractère de l’étiqueteuse, peut ne pas se lire : saisissez-le plutôt.

Seul **Scanner** lit les codes imprimés. Les sessions de scan, la vérification des boîtes et la caméra Capture ne lisent que les QR codes et les codes-barres.

## Écrire un tag NFC

Sur iPhone ou iPad, dans Réglages → Moi → Cet appareil → Tags NFC, activez **Afficher « Écrire un tag NFC » sur les étiquettes**. Désactivé par défaut, ce réglage reste sur cet appareil.

Utilisez l’adresse publique de Kept, pas l’URL Ingress de Home Assistant.

Créez un raccourci nommé `Prepare Kept NFC Tag`. Tout site web peut le lancer. Si l’entrée du raccourci ne commence pas par `https://kept.example/l/`, arrêtez le raccourci. Sinon, dans Toolbox Pro, réglez Scan NFC (TBP) sur Write, URI, avec l’entrée du raccourci comme valeur.

Sur iPhone, choisissez **Écrire un tag NFC** dans les options d’étiquette de tout objet ou lieu doté d’un code. Pour un lieu sans code, ajoutez d’abord un code d’étiquette. Approchez le tag et relisez-le pour vérifier la destination.

## Liens connexes

- [Sessions de scan](/fr/users/scanning-sessions/) pour scanner une boîte entière d’un coup.
- [Tags](/fr/users/tags/) pour dire ce qu’est d’autre un objet.
- [Utilisation quotidienne](/fr/users/everyday-use/) pour la vue d’ensemble.
