# Image du serveur du holter : Node-RED + module SQLite + flows du projet.
# Fonctionne sur PC (amd64) et sur Raspberry Pi OS 64 bits (arm64).
FROM nodered/node-red:5.0.10

# Module SQLite, même version que sur le PC de développement.
# L'image contient déjà les outils de compilation nécessaires à sqlite3.
# Les réessais rendent la construction possible sur une connexion instable.
RUN npm install --no-audit --no-fund --omit=dev \
        --fetch-retries=6 --fetch-retry-mintimeout=10000 --fetch-retry-maxtimeout=120000 \
        node-red-node-sqlite@~2.0.1 \
    && npm cache clean --force

# L'image de base fournit un /data/flows.json d'exemple qui appartient à root :
# Node-RED, qui tourne sous l'utilisateur node-red, ne pourrait pas le remplacer.
USER root
RUN rm -rf /data/flows.json /data/.npm && chown -R node-red:node-red /data
USER node-red

# Réglages et script de démarrage (sans aucun secret) + copie des flows.
COPY docker/settings.js /usr/src/node-red/settings-holter.js
COPY docker/demarrer.js /usr/src/node-red/demarrer.js
COPY node-red/flows.json /usr/src/node-red/flows-image.json

# 1. prépare /data (flows, identifiants TTN depuis le .env) ;
# 2. lance Node-RED avec le script officiel de l'image et nos réglages.
ENTRYPOINT ["/bin/bash", "-c", "node /usr/src/node-red/demarrer.js && exec /usr/src/node-red/entrypoint.sh --settings /usr/src/node-red/settings-holter.js"]
