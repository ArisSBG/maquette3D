# Déployer Maquette sur un VPS

Ce guide met le site en ligne sur ton propre serveur, en HTTPS, avec deux sous-domaines de `sacmh.bf` :

| Adresse | Rôle |
|---|---|
| **https://maquette.sacmh.bf** | le site (catalogue, configurateur, back office) |
| **https://fichiers.maquette.sacmh.bf** | les fichiers : modèles 3D, photos, logos et vues des clients |

Tout tourne dans Docker : le site, la base de données (PostgreSQL), le stockage des fichiers (MinIO)
et Caddy, qui obtient et renouvelle tout seul les certificats HTTPS.

Compter environ 30 minutes, dont 10 à 15 de construction de l'image.

---

## 1. Ce qu'il faut

- Un VPS **Ubuntu 22.04 ou 24.04**, avec un accès SSH root (ou un utilisateur `sudo`).
- **2 vCPU et 4 Go de RAM** conseillés. Avec 2 Go, ajouter de la mémoire d'échange (étape 3) : la construction de l'image en a besoin.
- **20 Go de disque** au moins (le système, Docker, et les fichiers des clients qui s'accumulent).
- L'accès à la zone DNS de `sacmh.bf`, chez ton registraire ou ton hébergeur DNS.

Dans la suite, remplace `IP_DU_VPS` par l'adresse IP publique de ton serveur.

---

## 2. Créer les sous-domaines (DNS)

Dans la zone DNS de `sacmh.bf`, ajoute deux enregistrements **A** :

| Type | Nom | Valeur | TTL |
|---|---|---|---|
| A | `maquette` | `IP_DU_VPS` | 3600 |
| A | `fichiers.maquette` | `IP_DU_VPS` | 3600 |

(Si ton serveur a aussi une adresse IPv6, ajoute les mêmes noms en **AAAA**.)

La propagation prend de quelques minutes à quelques heures. Pour vérifier depuis ton PC :

```powershell
nslookup maquette.sacmh.bf
```

```powershell
nslookup fichiers.maquette.sacmh.bf
```

Les deux doivent répondre `IP_DU_VPS`. **Attends que ce soit le cas avant l'étape 7** : Caddy ne peut
obtenir les certificats HTTPS que si les noms pointent déjà vers le serveur.

---

## 3. Préparer le serveur

Connecte-toi au VPS :

```powershell
ssh root@IP_DU_VPS
```

Puis, sur le serveur :

```sh
# Mises à jour
apt update && apt upgrade -y

# Docker (script officiel) et Git
curl -fsSL https://get.docker.com | sh
apt install -y git

# Pare-feu : SSH, HTTP et HTTPS uniquement
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

**Si le VPS a 2 Go de RAM ou moins**, ajoute 2 Go de mémoire d'échange :

```sh
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Vérifie que Docker fonctionne :

```sh
docker compose version
```

---

## 4. Envoyer le code sur le serveur

Le projet n'a pas encore de dépôt en ligne. Deux possibilités :

### Option A — une archive (le plus simple pour un premier test)

Sur ton PC, dans le dossier du projet :

```powershell
git archive --format=tar.gz -o maquette.tar.gz HEAD
```

```powershell
scp maquette.tar.gz root@IP_DU_VPS:/opt/
```

Sur le serveur :

```sh
mkdir -p /opt/maquette && tar xzf /opt/maquette.tar.gz -C /opt/maquette && rm /opt/maquette.tar.gz
```

`git archive` n'envoie que ce qui est commité : jamais ton `.env` ni tes fichiers locaux.

### Option B — depuis GitHub (conseillé pour les mises à jour)

Le code est sur **https://github.com/ArisSBG/maquette3D**. Sur le serveur :

```sh
git clone https://github.com/ArisSBG/maquette3D.git /opt/maquette
```

Si le dépôt est privé, GitHub demande ton identifiant et, comme mot de passe, un **jeton d'accès
personnel** (GitHub › Settings › Developer settings › Personal access tokens, droit « Contents : read »).

---

## 5. Configurer

Sur le serveur :

```sh
cd /opt/maquette/deploy
cp .env.example .env
```

Génère quatre secrets (lance la commande quatre fois et copie chaque résultat) :

```sh
openssl rand -hex 24
```

Puis ouvre le fichier :

```sh
nano .env
```

Remplis :

| Variable | Valeur |
|---|---|
| `SITE_DOMAIN` | `maquette.sacmh.bf` (déjà rempli) |
| `FILES_DOMAIN` | `fichiers.maquette.sacmh.bf` (déjà rempli) |
| `ACME_EMAIL` | ton email (alertes des certificats HTTPS) |
| `AUTH_SECRET` | un des secrets générés |
| `POSTGRES_PASSWORD` | un autre secret |
| `MINIO_ROOT_PASSWORD` | un autre secret |
| `DEFAULT_ADMIN_EMAIL` | l'email de ton compte administrateur |
| `DEFAULT_ADMIN_PASSWORD` | un mot de passe **long** (pas `admin123` : le site est public) |
| `SEED_DEMO` | `true` pour avoir les 3 produits de démonstration au départ, sinon `false` |

Enregistre avec `Ctrl+O`, `Entrée`, puis quitte avec `Ctrl+X`. Protège le fichier :

```sh
chmod 600 .env
```

---

## 6. Construire

Toujours dans `/opt/maquette/deploy` :

```sh
docker compose build app migrate
```

La première fois, compter 10 à 15 minutes (téléchargement des dépendances et compilation).
Les fois suivantes, c'est plus rapide grâce au cache.

---

## 7. Démarrer

```sh
# 1. Base de données et stockage
docker compose up -d postgres minio minio-init

# 2. Tables de la base + compte administrateur (+ produits de démonstration si SEED_DEMO=true)
docker compose run --rm migrate

# 3. Le site et le HTTPS
docker compose up -d
```

Vérifie que tout tourne :

```sh
docker compose ps
```

`app`, `caddy`, `postgres` et `minio` doivent être `Up` (et `healthy` pour ceux qui ont un contrôle de santé).

**Après le premier lancement**, si tu avais mis `SEED_DEMO=true`, repasse-le à `false` dans `.env` :
sinon, chaque `migrate` réinstallerait les produits de démonstration et écraserait les modifications
que tu leur aurais faites.

---

## 8. Vérifier

1. Ouvre **https://maquette.sacmh.bf** : le catalogue s'affiche, avec le cadenas HTTPS.
2. Ouvre un produit : le patron et la vue 3D se chargent.
3. Connecte-toi sur **https://maquette.sacmh.bf/connexion** avec `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD`.
4. Dans **Produits 3D**, crée un produit et envoie un fichier `.glb` : il doit apparaître dans le catalogue une fois publié.
5. Sur ton téléphone, fais une maquette avec un logo, sauvegarde-la, télécharge les 4 vues :
   elle doit apparaître dans **Maquettes clients** côté back office.

---

## 9. Mettre à jour le site

Après de nouvelles modifications sur ton PC (et un commit) :

**Option A (archive)** : refais l'archive, envoie-la, et décompresse-la par-dessus :

```powershell
git archive --format=tar.gz -o maquette.tar.gz HEAD
```

```powershell
scp maquette.tar.gz root@IP_DU_VPS:/opt/
```

```sh
tar xzf /opt/maquette.tar.gz -C /opt/maquette && rm /opt/maquette.tar.gz
```

**Option B (GitHub)** : `git push` sur ton PC, puis sur le serveur `cd /opt/maquette && git pull`.

Puis, dans les deux cas :

```sh
cd /opt/maquette/deploy
docker compose build app migrate
docker compose run --rm migrate
docker compose up -d
```

Le fichier `.env` et les données (base, fichiers, certificats) sont conservés : ils sont hors du code.

---

## 10. Sauvegardes

Le script `deploy/sauvegarde.sh` sauvegarde la base et tous les fichiers, et garde les 14 derniers jours :

```sh
chmod +x /opt/maquette/deploy/sauvegarde.sh
/opt/maquette/deploy/sauvegarde.sh
```

Pour le lancer chaque nuit à 2 h 30 :

```sh
crontab -e
```

et ajoute la ligne :

```
30 2 * * * /opt/maquette/deploy/sauvegarde.sh >> /var/log/maquette-sauvegarde.log 2>&1
```

Les sauvegardes sont dans `/opt/maquette-sauvegardes`. **Copie-les régulièrement hors du VPS** (une
panne ou une erreur sur le serveur emporterait aussi les sauvegardes). Depuis ton PC :

```powershell
scp -r root@IP_DU_VPS:/opt/maquette-sauvegardes .
```

### Restaurer

```sh
cd /opt/maquette/deploy
docker compose stop app

# Base de données (remplace le nom du fichier)
docker compose exec -T postgres pg_restore -U maquette -d maquette --clean --if-exists < /opt/maquette-sauvegardes/base_AAAA-MM-JJ_HHMM.dump

# Fichiers
docker compose stop minio
docker run --rm -v maquette_miniodata:/data -v /opt/maquette-sauvegardes:/backup alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/fichiers_AAAA-MM-JJ_HHMM.tar.gz -C /data"

docker compose up -d
```

---

## 11. En cas de problème

**Voir ce qui se passe** :

```sh
cd /opt/maquette/deploy
docker compose logs -f app      # le site
docker compose logs -f caddy    # HTTPS et certificats
```

| Symptôme | Cause probable | Solution |
|---|---|---|
| Le navigateur signale un certificat invalide | Le DNS ne pointait pas encore vers le VPS au démarrage | Vérifier `nslookup`, puis `docker compose restart caddy` |
| `ERR_CONNECTION_REFUSED` | Pare-feu (du VPS ou de l'hébergeur) | `ufw status` ; ouvrir aussi 80 et 443 dans le panneau de l'hébergeur s'il en a un |
| Le site s'affiche mais pas la 3D ni les photos | `fichiers.maquette.sacmh.bf` ne répond pas | Vérifier son enregistrement DNS et `docker compose logs caddy` |
| Impossible de se connecter au back office | Compte non créé | `docker compose run --rm migrate`, puis vérifier `DEFAULT_ADMIN_*` dans `.env` |
| La construction s'arrête (« Killed ») | Mémoire insuffisante | Ajouter la mémoire d'échange (étape 3) et relancer |
| `port is already allocated` (80 ou 443) | Un autre site utilise déjà ces ports | Voir « Le port 80 est déjà utilisé par un autre site » ci-dessous |

**Console du stockage (MinIO)**, pour voir les fichiers : elle n'est pas exposée sur Internet. Depuis
ton PC, ouvre un tunnel SSH :

```powershell
ssh -L 9001:127.0.0.1:9001 root@IP_DU_VPS
```

puis va sur http://localhost:9001 avec `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`.

---

## Le port 80 est déjà utilisé par un autre site

Message typique au démarrage : `Bind for 0.0.0.0:80 failed: port is already allocated`.
Un seul programme peut tenir les ports 80 et 443, et Let's Encrypt en a besoin pour les certificats :
on ne « change » donc pas le port de Maquette. C'est le serveur web de l'autre site qui transmet
aussi les deux sous-domaines de Maquette. Le reste ne change pas.

**1. Savoir quel serveur web tient le port 80** :

```sh
sudo ss -ltnp | grep -E ':(80|443) '
docker ps --format "table {{.Names}}	{{.Image}}	{{.Ports}}"
```

- `nginx` dans la première commande (et pas dans la seconde) → Nginx installé sur le serveur : suivre ci-dessous.
- un conteneur **Caddy** d'un autre projet dans la seconde (ex. `fitai-caddy-1`) → voir « Cas : le Caddy
  d'un autre projet » plus bas.
- un autre conteneur (traefik, nginx-proxy-manager…) → la configuration dépend de ce proxy.

**2. Démarrer Maquette sans son propre HTTPS.** Dans `deploy/.env`, la ligne `COMPOSE_PROFILES`
doit être vide (ou absente) :

```
COMPOSE_PROFILES=
APP_PORT=3000
MINIO_PORT=9000
```

(Si 3000 ou 9000 sont déjà pris sur le serveur, choisir d'autres ports, par exemple 3100 et 9100.)
Puis :

```sh
cd /opt/maquette/deploy
docker compose rm -sf caddy     # retire le conteneur Caddy créé par la première tentative
docker compose up -d
curl -sI http://127.0.0.1:3000 | head -1     # doit répondre HTTP/1.1 200
```

**3. Ajouter les sous-domaines à Nginx et obtenir les certificats** :

```sh
cd /opt/maquette/deploy
sudo cp nginx-maquette.conf /etc/nginx/sites-available/maquette
sudo ln -s /etc/nginx/sites-available/maquette /etc/nginx/sites-enabled/maquette
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d maquette.sacmh.bf -d fichiers.maquette.sacmh.bf
```

`nginx -t` doit afficher « syntax is ok ». Certbot ajoute le HTTPS et renouvelle seul les certificats.
L'autre site n'est pas touché : Nginx répartit selon le nom de domaine demandé.

### Cas : le Caddy d'un autre projet (conteneur) tient les ports 80/443

Maquette rejoint le réseau Docker de ce Caddy, qui transmet les deux sous-domaines et gère leurs
certificats. L'autre projet n'est pas modifié, à part deux blocs ajoutés à son Caddyfile.

**1. Trouver le réseau et le Caddyfile de ce Caddy** (remplacer `fitai-caddy-1` si besoin) :

```sh
docker inspect fitai-caddy-1 --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}'
docker inspect fitai-caddy-1 --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
```

La première ligne donne le nom du réseau (ex. `fitai_default`) ; la seconde, le fichier Caddyfile sur
le serveur (la ligne qui finit par `-> /etc/caddy/Caddyfile`).

**2. Dans `deploy/.env` de Maquette** :

```
COMPOSE_PROFILES=
COMPOSE_PATH_SEPARATOR=:
COMPOSE_FILE=docker-compose.yml:docker-compose.proxy.yml
PROXY_NETWORK=fitai_default
```

puis redémarrer Maquette :

```sh
cd /opt/maquette/deploy
docker rm -f maquette-caddy-1 2>/dev/null
docker compose up -d
```

**3. Ajouter les deux sous-domaines à ce Caddy** : copier le contenu de
`deploy/caddy-maquette.caddyfile` à la fin de son Caddyfile (chemin trouvé à l'étape 1), puis
vérifier et recharger, sans couper l'autre site :

```sh
cat /opt/maquette/deploy/caddy-maquette.caddyfile | sudo tee -a CHEMIN_DU_CADDYFILE
docker exec fitai-caddy-1 caddy validate --config /etc/caddy/Caddyfile
docker exec fitai-caddy-1 caddy reload --config /etc/caddy/Caddyfile
```

`validate` doit finir par « Valid configuration ». Si ce n'est pas le cas, ne pas lancer `reload` :
retirer les lignes ajoutées et me transmettre le message. Les certificats HTTPS arrivent en
quelques secondes (`docker logs fitai-caddy-1 --tail 30`).

---

## 12. Sécurité : à retenir

- Le fichier `deploy/.env` contient tous les secrets : il reste sur le serveur, jamais dans Git ni dans un message.
- Les comptes de test du développement (`root@chart.test`…) ne sont **jamais** créés en production.
- La base de données et le stockage ne sont pas joignables depuis Internet : seul Caddy (ports 80 et 443) l'est.
- Mets à jour le système de temps en temps : `apt update && apt upgrade -y`.
