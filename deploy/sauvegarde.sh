#!/bin/sh
# Sauvegarde quotidienne : base de données + fichiers (modèles 3D, logos et vues des clients).
# Installation (une fois) : chmod +x sauvegarde.sh, puis « crontab -e » et ajouter :
#   30 2 * * * /opt/maquette/deploy/sauvegarde.sh >> /var/log/maquette-sauvegarde.log 2>&1
# Les 14 dernières sauvegardes sont conservées dans /opt/maquette-sauvegardes.
# Pensez à copier ce dossier HORS du VPS de temps en temps (une panne du serveur emporte tout).
set -eu

cd "$(dirname "$0")"
DEST=/opt/maquette-sauvegardes
STAMP=$(date +%Y-%m-%d_%H%M)
mkdir -p "$DEST"

# Base de données (format compressé, restaurable avec pg_restore)
docker compose exec -T postgres pg_dump -U maquette -d maquette -Fc > "$DEST/base_$STAMP.dump"

# Fichiers : archive du volume de stockage, lu par un conteneur jetable
docker run --rm -v maquette_miniodata:/data:ro -v "$DEST":/backup alpine \
  tar czf "/backup/fichiers_$STAMP.tar.gz" -C /data .

# Rotation : on garde les 14 plus récentes de chaque type
ls -1t "$DEST"/base_*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
ls -1t "$DEST"/fichiers_*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "$(date) sauvegarde OK : $DEST/base_$STAMP.dump, $DEST/fichiers_$STAMP.tar.gz"
