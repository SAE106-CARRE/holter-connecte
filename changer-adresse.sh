#!/bin/bash
# À lancer sur la Raspberry Pi quand elle change de réseau (maison, fac, partage de connexion) :
#   bash ~/holter-connecte/changer-adresse.sh
# Écrit la nouvelle adresse dans .env et relance le serveur. La base n'est pas touchée.
cd "$(dirname "$0")" || exit 1

# Adresse de la carte réseau qui mène à Internet, sinon la première adresse de la machine.
ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')
[ -z "$ip" ] && ip=$(hostname -I | cut -d' ' -f1)
if [ -z "$ip" ]; then echo "Pas de réseau : vérifie le câble ou le Wi-Fi, puis relance."; exit 1; fi

nom="$(hostname).local"
cp .env .env.avant && chmod 600 .env.avant      # retour possible en cas de coupure
sed -i 's/\r$//; /^HOLTER_IP=/d; /^HOLTER_HOTES=/d' .env
printf '\nHOLTER_HOTES=localhost %s\nHOLTER_IP=%s\n' "$nom" "$ip" >> .env
sed -i '/^$/N;/^\n$/D' .env                      # pas de lignes vides qui s'accumulent
chmod 600 .env                                   # secrets : lisibles par toi seul

sudo docker compose up -d || exit 1
echo
echo "Adresse à ouvrir :  https://$ip/login"
echo "ou, plus stable  :  https://$nom/login"
