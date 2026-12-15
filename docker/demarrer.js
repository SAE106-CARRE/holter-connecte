// Prépare le dossier /data (le volume) juste avant le démarrage de Node-RED.
//
// 1. Copie les flows embarqués dans l'image (copie de node-red/flows.json) et
//    remplace le chemin Windows de la base par un chemin dans le volume.
//    La référence reste node-red/flows.json : une modification faite dans
//    l'éditeur du conteneur est écrasée au prochain démarrage.
// 2. Écrit les identifiants MQTT de TTN à partir des variables d'environnement,
//    pour que la clé d'API ne soit jamais dans l'image ni dans Git.

const fs = require('fs');

// Remplace un fichier même s'il appartient à un autre utilisateur (ex. root) :
// le dossier /data appartient à node-red, qui peut donc supprimer puis recréer.
function ecrire(chemin, contenu, options) {
    fs.rmSync(chemin, { force: true });
    fs.writeFileSync(chemin, contenu, options);
}

const flows = JSON.parse(fs.readFileSync('/usr/src/node-red/flows-image.json', 'utf8'));

const base = flows.find(n => n.id === 'db_holter');
if (!base) throw new Error('nœud db_holter introuvable dans flows.json');
base.db = process.env.HOLTER_DB || '/data/holter.db';

// Compte médecin : sur le PC, on clique sur le bouton « Créer / mettre à jour
// le compte médecin ». Dans le conteneur, l'éditeur peut être désactivé :
// le bouton se déclenche donc tout seul au démarrage si MEDECIN_MDP est rempli.
const boutonCompte = flows.find(n => n.id === 'inj_creer');
if (boutonCompte && process.env.MEDECIN_MDP) {
    boutonCompte.once = true;
    boutonCompte.onceDelay = '3';
}

// Compte administrateur (page /admin) : même principe avec ADMIN_MDP.
const boutonAdmin = flows.find(n => n.id === 'adm_inj_creer');
if (boutonAdmin && process.env.ADMIN_MDP) {
    boutonAdmin.once = true;
    boutonAdmin.onceDelay = '4';
}

// Patients virtuels : même principe pour le bouton « Créer 4 patients virtuels ».
// Il peut être rejoué sans risque (INSERT OR IGNORE, puis les 24 dernières heures
// sont recalculées) : cela comble aussi le trou laissé par un arrêt du conteneur.
// Il passe après le compte médecin, auquel les patients sont rattachés.
const boutonVirtuels = flows.find(n => n.id === 'inj_v_creer4');
if (boutonVirtuels && process.env.HOLTER_VIRTUELS === '1') {
    boutonVirtuels.once = true;
    boutonVirtuels.onceDelay = '8';
}

ecrire('/data/flows.json', JSON.stringify(flows, null, 2));

const appId = process.env.TTN_APP_ID || '';
const cle = process.env.TTN_API_KEY || '';
if (!appId || !cle) {
    console.warn('[holter] TTN_APP_ID ou TTN_API_KEY absent du .env : pas de connexion à TTN.');
}
ecrire('/data/flows_cred.json',
    JSON.stringify({ cfg_ttn_mqtt: { user: appId ? appId + '@ttn' : '', password: cle } }),
    { mode: 0o600 });

console.log('[holter] flows prêts, base : ' + base.db);
