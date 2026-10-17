#!/bin/sh
# Prépare Alexandrie pour Vercel : le site (dist/) ET le serveur (/api), dans le dossier .deploy/.
#   npm run deploy:vercel            → prépare .deploy/ puis crée un déploiement de test (Preview)
#   npm run deploy:vercel -- --prod  → prépare .deploy/ puis met en ligne sur alexandrie-ia.vercel.app
# Les clés ne sont jamais copiées : Vercel les lit dans Project → Settings → Environment Variables.
set -e
cd "$(dirname "$0")/.."

npx tsc -b
npx vite build

rm -rf .deploy
mkdir -p .deploy/api .deploy/.vercel
cp -R dist/. .deploy/
# Serveur : un seul fichier, sans node_modules (fonction Vercel).
npx esbuild server/vercel.ts --bundle --platform=node --format=esm --target=node22 \
  --outfile=.deploy/api/index.mjs --log-level=warning \
  --banner:js="import{createRequire}from'node:module';const require=createRequire(import.meta.url);"

cat > .deploy/vercel.json <<'JSON'
{
  "functions": {"api/index.mjs": {"maxDuration": 300}},
  "rewrites": [
    {"source": "/api/:path*", "destination": "/api/index.mjs?path=:path*"},
    {"source": "/((?!api/|assets/).*)", "destination": "/index.html"}
  ]
}
JSON
# Projet Vercel existant « alexandrie » (adresse alexandrie-ia.vercel.app).
cat > .deploy/.vercel/project.json <<'JSON'
{"projectId":"prj_uneb3oQM9IWv1eD3qSW94jwYmGHX","orgId":"team_B6duFv1M8H8usBOrm9ATNJrh","projectName":"alexandrie"}
JSON

echo ""
echo "  Dossier .deploy/ prêt (site + serveur)."
cd .deploy
npx vercel@latest deploy "$@"
