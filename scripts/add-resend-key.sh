#!/bin/sh
# Ajoute la clé Resend (double authentification) dans .env.local sans l'afficher, puis l'envoie sur Vercel.
#   sh scripts/add-resend-key.sh
cd "$(dirname "$0")/.."
printf "Colle ta clé Resend (elle commence par re_), puis appuie sur Entrée : "
stty -echo 2>/dev/null; read KEY; stty echo 2>/dev/null; echo
case "$KEY" in
  re_*) ;;
  *) echo "Ce n'est pas une clé Resend (elle doit commencer par re_). Rien n'a été modifié."; exit 1 ;;
esac
# Remplace une éventuelle ancienne ligne, puis ajoute la nouvelle.
grep -v '^RESEND_API_KEY=' .env.local > .env.local.tmp && mv .env.local.tmp .env.local
printf '\nRESEND_API_KEY=%s\n' "$KEY" >> .env.local
echo "Clé enregistrée dans .env.local."
sh scripts/vercel-env.sh
