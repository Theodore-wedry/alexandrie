#!/bin/sh
# Lance Alexandrie : version normale (5179) et version admin (5181).
# Si elles tournent déjà, on le dit au lieu d'échouer.
up() { curl -s -m 2 "http://localhost:$1/api/status" >/dev/null 2>&1; }
busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

if up 5179 && up 5181; then
  echo ""
  echo "  Alexandrie tourne déjà, rien à faire :"
  echo "    Site et app : http://localhost:5179/"
  echo "    Admin       : http://localhost:5181/chat"
  echo ""
  exit 0
fi
for p in 5179 5181; do
  if busy "$p" && ! up "$p"; then
    echo "Le port $p est pris par un autre programme. Ferme-le, puis relance npm start."
    exit 1
  fi
done

trap 'kill 0' EXIT
up 5179 || npx vite --host 0.0.0.0 --port 5179 --strictPort &
# La version admin passe ses requêtes /api au serveur principal (un seul gardien des données).
up 5181 || VITE_ADMIN=true ALEXANDRIE_API_PROXY=http://localhost:5179 npx vite --host 0.0.0.0 --port 5181 --strictPort &
sleep 3
echo ""
echo "  Alexandrie est lancée. Laisse ce terminal ouvert."
echo "    Site et app : http://localhost:5179/"
echo "    Admin       : http://localhost:5181/chat"
echo ""
wait
