#!/bin/bash
# Remplace le mot de passe de l'éditeur Node-RED. À lancer sur la Raspberry Pi :
#   bash ~/holter-connecte/mdp-node-red.sh
# Seule l'empreinte bcrypt est écrite dans .env, jamais le mot de passe.
# Les comptes du site (médecin, patient, admin) et la base ne sont pas touchés.
cd "$(dirname "$0")" || exit 1

read -rsp "Nouveau mot de passe Node-RED (rien ne s'affiche, c'est normal) : " mdp; echo
read -rsp "Encore une fois : " mdp2; echo
if [ "$mdp" != "$mdp2" ]; then echo "Les deux mots de passe sont différents. Relance le script."; exit 1; fi
if [ ${#mdp} -lt 8 ]; then echo "8 caractères minimum. Relance le script."; exit 1; fi

echo "Calcul de l'empreinte..."
empreinte=$(printf '%s\n' "$mdp" | sudo docker run --rm -i --entrypoint npx holter-nodered node-red admin hash-pw 2>/dev/null \
    | grep -oE '\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}')
if [ -z "$empreinte" ]; then echo "Échec du calcul : rien n'a été modifié."; exit 1; fi

cp .env .env.avant && chmod 600 .env.avant
sed -i 's/\r$//; /^NODE_RED_ADMIN_HASH=/d; /^NODE_RED_ADMIN_USER=/d' .env
# Apostrophes obligatoires : sans elles, docker compose interpréterait les « $ » de l'empreinte.
printf "\nNODE_RED_ADMIN_USER=admin\nNODE_RED_ADMIN_HASH='%s'\n" "$empreinte" >> .env
chmod 600 .env          # secrets : lisibles par toi seul
sudo docker compose up -d || exit 1

echo "Redémarrage de Node-RED, patiente (jusqu'à 3 minutes)..."
for _ in $(seq 1 60); do
    code=$(printf '%s' "$mdp" | curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
        -d client_id=node-red-editor -d grant_type=password -d 'scope=*' -d username=admin \
        --data-urlencode password@- "http://127.0.0.1:1880/auth/token")
    if [ "$code" = 200 ]; then echo "C'est bon : identifiant admin, avec ton nouveau mot de passe."; exit 0; fi
    if [ "$code" = 401 ] || [ "$code" = 403 ]; then break; fi
    sleep 3
done
echo "La connexion n'a pas pu être vérifiée (code $code). Envoie ce message à Claude."
exit 1
