---
title: Sauvegardes
description: Instantanés restic chiffrés pris chaque nuit de la base de données, des fichiers et d'une copie lisible, vers un autre disque, un compartiment S3 ou un serveur SFTP.
sidebar:
  order: 1
---

Chaque nuit, Kept prend un **instantané restic** : chiffré avec un mot de passe de votre choix,
dédupliqué (une nuit sans nouveauté n'ajoute presque rien) et envoyé vers un emplacement qui n'est pas le disque du serveur lui-même.

## Ce qu'un instantané contient

- **La base de données**, exportée d'un instant cohérent, avec un manifeste du nombre de lignes de chaque table et un condensé de ses données, pour qu'une restauration puisse prouver qu'elle a bien ramené exactement ce qui était là.
- **Les fichiers** (photos, reçus, documents), lorsqu'ils sont stockés sur le disque du serveur. Avec le stockage de fichiers S3, ce n'est pas le cas : voir [ci-dessous](#quand-les-fichiers-sont-dans-s3).
- **Une copie lisible de chaque lieu** : pages web, tableurs, vignettes et reçus qui s'ouvrent dans un navigateur avec rien d'autre que restic. Voir
  [lire votre inventaire avec restic seul](/fr/admin/read-with-restic/).

Les clés ne sont **pas** dans la sauvegarde. Conservez [le kit de récupération](/fr/admin/recovery-kit/) ailleurs.

## Où cela peut aller

| Cible | Ce que vous indiquez | Le dépôt restic |
|---|---|---|
| Un répertoire : un autre disque, ou un partage NAS monté sur le serveur | son chemin, en dehors de `KEPT_DATA_DIR` | `<directory>/restic` |
| Un compartiment compatible S3 : AWS, ou le point de terminaison S3 d'un autre fournisseur | le point de terminaison, la région, le compartiment, le préfixe et les clés | `restic/` sous le préfixe |
| Un serveur SFTP | hôte, port, utilisateur, chemin, sa clé d'hôte et une clé privée | le chemin que vous indiquez |

Définissez une seule cible. Privilégiez une autre machine ou un autre site : un répertoire sur le même disque que les données de Kept est refusé, et la page de statut avertit lorsque la cible partage un disque avec lui. Le point de terminaison S3 de Cloudflare R2 a déjà servi avec Kept ; celui de Backblaze B2 devrait fonctionner mais n'a pas été testé. SFTP fige la clé d'hôte du serveur et ne se connecte que si elle correspond.

## L'activer

Tout se règle dans **Administration → Sauvegardes**, par un administrateur d'instance, en HTTPS, après avoir pris connaissance du [kit de récupération](/fr/admin/recovery-kit/) :

1. **Choisissez où vont les sauvegardes** et remplissez ses champs.
2. **Définissez le mot de passe**, d'au moins 12 caractères. **Pas de mot de passe, pas de sauvegarde :** Kept n'écrit jamais de sauvegarde non chiffrée. Perdez le mot de passe et la sauvegarde devient illisible, c'est pourquoi il figure dans le kit de récupération.
3. **Enregistrer.** La sauvegarde s'exécute chaque nuit à l'heure affichée (UTC).
4. **Tester** : Kept ouvre le dépôt avec le mot de passe enregistré, ou propose de le créer. Une cible qui ne répond pas en 45 secondes est signalée, avec la raison ("Injoignable", "Mauvais mot de passe"). **Lancer maintenant** lance une sauvegarde immédiatement.

**Un compartiment ou SFTP n'a besoin de rien d'autre dès que Docker Compose utilise le `compose.yaml` de 1.14.9 ; Helm n'a besoin de rien.** Un répertoire demande d'abord que ce disque soit monté dans le conteneur (ci-dessous), puisque Kept ne peut écrire que là où le conteneur voit.

### Ce que la page conserve, et qui le voit

- Les réglages sont stockés dans la base de données de Kept. Le mot de passe, la clé secrète du compartiment et la clé privée SFTP sont **chiffrés avec la clé secrète de Kept** avant d'être stockés, et ne sont jamais renvoyés au navigateur : la page affiche "Enregistré, plus jamais affiché" et un bouton "Remplacer".
- Ils ne sont jamais écrits dans un journal, et le journal d'audit enregistre qu'un secret a changé, jamais sa valeur. Comme tout secret dans Kept, la sauvegarde de la base de données les contient toujours chiffrés.
- Seuls les administrateurs d'instance peuvent ouvrir la page ou y modifier quoi que ce soit. "Tester" est limité à 10 essais en 10 minutes par administrateur.
- Une modification rend obsolète un kit de récupération téléchargé : téléchargez-le à nouveau.

### Défini par le serveur à la place

Une variable d'environnement prime sur la page et y apparaît comme "Défini par l'environnement du serveur", en lecture seule, pour qu'un opérateur puisse fixer un champ dans le déploiement : `KEPT_BACKUP_DIR`, `KEPT_BACKUP_S3_*` ou `KEPT_BACKUP_SFTP*` fixent la cible, `KEPT_BACKUP_PASSWORD` le mot de passe, `KEPT_BACKUP_TIME` et `KEPT_BACKUP_KEEP_*` leurs propres champs. Une installation qui les définit continue de fonctionner comme avant. Voir la [référence de configuration](/fr/reference/configuration/).

### La connexion du propriétaire

Une sauvegarde exporte chaque table, elle s'exécute donc en tant que propriétaire de la base de données : le processus qui exécute les tâches d'arrière-plan de Kept a besoin de `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose :** `compose.yaml` donne au service `kept` la connexion du propriétaire à partir de la 1.14.9, son mot de passe en lecture seule depuis le volume `kept-owner`. Avec un `compose.yaml` plus ancien, téléchargez celui de cette version ([mises à niveau](/fr/admin/upgrades/)) ; un `compose.override.yaml` qui ajoutait la connexion fonctionne toujours et peut être retiré.
  Une installation antérieure à la 1.13.0 qui garde `KEPT_DB_OWNER_PASSWORD` dans `.env` a ce mot de passe dans l'URL à la place, donc dans l'environnement du conteneur `kept` (`docker inspect` le montre).
- **Helm :** `backup.enabled` (activé par défaut) la donne au pod qui exécute les tâches.
- **Proxmox VE :** l’installation la donne à Kept. **Unraid :** elle n’est pas configurée, donc
  sauvegardez le dossier appdata ([installer sur Unraid](/fr/install/unraid/#sauvegardes)).
- Sans elle, Administration → Sauvegardes indique "Les sauvegardes ne peuvent pas encore s’exécuter" et **Lancer maintenant** attend ; une sauvegarde configurée malgré tout déclenche une alerte pour les administrateurs chaque nuit, pas un trou silencieux.

### Une cible répertoire

Montez le disque sur `kept` et sur `migrate` (qui prend l'instantané avant une mise à niveau), avec un `compose.override.yaml` à côté de `compose.yaml` :

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Puis choisissez **Dossier** avec le chemin `/backups`. Le répertoire doit appartenir à l'utilisateur de Kept :

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

Avec Helm, `backup.persistence` lui donne un volume sur `/backups`.

### Home Assistant

L'[application Home Assistant](/fr/install/home-assistant/) n'exécute pas les sauvegardes propres à Kept : les sauvegardes de Home Assistant contiennent la base de données, les fichiers et les clés de Kept. Administration → Sauvegardes l'indique là, et ne propose aucun réglage.

## Quand et combien de temps

- **Quand :** chaque nuit à l'heure définie dans Administration → Sauvegardes, `HH:MM` en UTC (par défaut `02:30`).
  Une nouvelle heure s'applique dès la nuit suivante, sans redémarrage ; `KEPT_BACKUP_TIME` la fixe à la place.
- **Lancer maintenant** en lance un immédiatement ; appuyer à nouveau pendant qu'il attend ou s'exécute est refusé
  ("Une sauvegarde est déjà en cours") plutôt que d'être mis en file deux fois. Une sauvegarde interrompue par un redémarrage ou par un manque de mémoire ne la bloque pas ; le lancement suivant la marque comme interrompue.
- **Sur une petite machine** (moins de 4 Go, ou une limite de conteneur sous 4 Go) restic tourne sur au
  plus deux cœurs avec une limite souple de mémoire ; `GOMAXPROCS` et `GOMEMLIMIT` dans l'environnement de Kept (avec Compose,
  un `compose.override.yaml`) remplacent les deux.
- **Combien de temps ils sont conservés :** le dernier instantané de chacun des **7 derniers jours, 4 semaines et 6
  derniers mois** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). Le `KEPT_BACKUP_KEEP` de l'alpha est
  lu comme le nombre quotidien pour une version. Les instantanés pris avant une mise à jour gardent leurs 3 derniers.
- **Une sauvegarde anormalement petite** (un export de moins de la moitié de la taille de la dernière bonne, ou bien moins
  d'objets, d'emplacements ou de fichiers) est quand même effectuée, mais rien d'ancien n'est supprimé cette nuit-là et les administrateurs sont
  alertés, pour qu'une mauvaise nuit ne puisse jamais écarter les bons instantanés.

## Le surveiller

Administration → Statut affiche la dernière sauvegarde et son âge, le nombre d'instantanés, la taille du dépôt,
le dernier exercice de restauration et les disques. Les administrateurs sont alertés par courriel et notification poussée lorsque :

| Alerte | Quand |
|---|---|
| Échec de la sauvegarde | un lancement échoue |
| Sauvegarde obsolète | aucune bonne sauvegarde depuis 36 heures alors qu'une cible est définie |
| Taille suspecte | un lancement était bien plus petit que le dernier bon |
| Espace disque faible | le disque de données ou une cible répertoire est plein à 85 % |
| Versionnage du compartiment désactivé | les fichiers sont dans S3 et le compartiment ne conserve aucune ancienne version |
| Exercice de restauration dû | aucun [exercice de restauration](/fr/admin/restore/#lexercice-mensuel) depuis 30 jours |

`/metrics` (avec `KEPT_METRICS_TOKEN`) ajoute l'heure de la dernière bonne sauvegarde et l'utilisation des disques. Voir
[surveillance](/fr/admin/observability/).

## Quand les fichiers sont dans S3

restic sauvegarde les fichiers sur le disque, pas les objets d'un compartiment. Avec `KEPT_STORAGE=s3`, l'instantané contient
la base de données, le manifeste et la copie lisible, et **le compartiment garde les fichiers en sécurité lui-même** :
activez le **versionnage du compartiment** (et, si votre fournisseur l'offre, la réplication vers une autre région). Kept
vérifie le versionnage à chaque lancement et alerte tant qu'il est désactivé. Le contrôle hebdomadaire et l'exercice de restauration
comparent le condensé de chaque fichier du manifeste avec le compartiment.

## Les sauvegardes de l'alpha

Les sauvegardes antérieures à restic, faites par l'alpha (`runs/` et `blobs/` à côté du nouveau répertoire `restic/`), ne
sont plus jamais écrites, et restent restaurables avec `kept admin restore --legacy <id>` pour une version. Supprimez-les
dès qu'un instantané restic a passé un exercice de restauration.
