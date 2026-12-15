# Image du serveur du holter : Node-RED + module SQLite + flows du projet.
# Fonctionne sur PC (amd64) et sur Raspberry Pi OS 64 bits (arm64).
FROM nodered/node-red:5.0.10

# Module SQLite, même version que sur le PC de développement.
# L'image contient déjà les outils de compilation nécessaires à sqlite3.
RUN npm install --no-audit --no-fund --omit=dev node-red-node-sqlite@~2.0.1

# Réglages et script de démarrage (sans aucun secret) + copie des flows.
COPY docker/settings.js /usr/src/node-red/settings-holter.js
COPY docker/demarrer.js /usr/src/node-red/demarrer.js
COPY node-red/flows.json /usr/src/node-red/flows-image.json

# 1. prépare /data (flows, identifiants TTN depuis le .env) ;
# 2. lance Node-RED avec le script officiel de l'image et nos réglages.
ENTRYPOINT ["/bin/bash", "-c", "node /usr/src/node-red/demarrer.js && exec /usr/src/node-red/entrypoint.sh --settings /usr/src/node-red/settings-holter.js"]
