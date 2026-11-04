#!/bin/sh
# Copie les variables serveur de .env.local vers Vercel (Production), sans jamais afficher les valeurs.
#   sh scripts/vercel-env.sh
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
mkdir -p "$DIR/.vercel"
echo '{"projectId":"prj_uneb3oQM9IWv1eD3qSW94jwYmGHX","orgId":"team_B6duFv1M8H8usBOrm9ATNJrh","projectName":"alexandrie"}' > "$DIR/.vercel/project.json"
for NAME in ANTHROPIC_API_KEY SUPABASE_URL SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY ADMIN_EMAIL ADMIN_PASSWORD_HASH RESEND_API_KEY MAIL_FROM PERSONAL_CODE_HASH QUANTX_ACCOUNTS LOGO_DEV_KEY MARKETAUX_API_KEY; do
  VALUE=$(grep "^$NAME=" .env.local | head -1 | cut -d= -f2- | tr -d '\r')
  if [ -z "$VALUE" ]; then echo "  $NAME : vide dans .env.local, ignorée"; continue; fi
  npx vercel@latest env rm "$NAME" production -y --cwd "$DIR" >/dev/null 2>&1
  if printf '%s' "$VALUE" | npx vercel@latest env add "$NAME" production --cwd "$DIR" >/dev/null 2>&1
  then echo "  $NAME : OK"; else echo "  $NAME : ÉCHEC"; fi
done
rm -rf "$DIR"
echo "Variables envoyées. Lance maintenant : npm run deploy:vercel -- --prod"
