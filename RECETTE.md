# Recette du holter connecté

Checklist du cahier des charges (section 9). Les lignes marquées **auto** sont vérifiées par `node tests\recette.js` ; les autres se prouvent par une capture d'écran ou une courte vidéo, à ranger dans le carnet de bord.

Avant la recette : Node-RED lancé, compte médecin créé, onglet 9 : « Créer 4 patients virtuels » puis « Démarrer le générateur ».

## Connexion et sécurité

| ✔ | Test | Exigences | Comment | Preuve |
|---|---|---|---|---|
| ☐ | Le médecin se connecte et arrive sur sa liste de patients | C1 | auto + navigateur | capture de `/medecin` |
| ☐ | Le patient se connecte et arrive sur sa propre fiche | C1 | auto + navigateur (accès créé depuis la fiche) | capture de `/patient` |
| ☐ | Après déconnexion, le bouton « retour » ne redonne pas accès aux données | C2 | auto (ancien cookie refusé, 401) + navigateur | vidéo : déconnexion puis retour |
| ☐ | Un patient qui remplace son numéro par celui d'un autre dans l'URL de l'API reçoit 403 | S3 | auto | capture de `/api/patients/1` ouvert par le patient |
| ☐ | Aucun mot de passe en clair dans la base | S1 | manuel : onglet 4, « Afficher les comptes » : la colonne commence par `scrypt$` | capture du nœud debug |
| ☐ | Aucune clé TTN dans le dépôt Git | S6 | manuel : `git grep -n -E "NNSXS\.[A-Z0-9]{10}"` ne renvoie rien | capture de la commande |
| ☐ | 5 mauvais mots de passe bloquent l'appareil 5 min pour ce compte ; un autre appareil se connecte toujours | C4 | auto + téléphone (se tromper 5 fois sur le téléphone, se connecter sur le PC) | vidéo |
| ☐ | Avec un mot de passe provisoire, seule la page de changement s'ouvre | S11 | auto + navigateur | capture |
| ☐ | Un message Telegram contient « Patient n° … », pas le nom ; le même numéro est sur la page médecin | T9 | manuel (onglet 3, « Simuler : critique 156 BPM ») | capture du téléphone |
| ☐ | La sauvegarde de la nuit est copiée sur le PC par `recuperer-sauvegarde.cmd`, puis ouverte par `outils\restaurer-sauvegarde.js` | S13 | auto (sauvegarde de moins de 26 h) + manuel | capture : « Contrôle de la base : ok » |
| ☐ | Trop de mauvais mots de passe : message « CONNEXIONS SUSPECTES » sur Telegram et ligne au journal | S14 | auto (journal ; message : `tests/telegram.js`) + téléphone | capture |
| ☐ | Changer son mot de passe : l'actuel est exigé, puis la connexion marche avec le nouveau | S11 | auto + navigateur (bouton « Mot de passe ») | capture de la fenêtre |

## Administration

Avant : `ADMIN_MDP` rempli (dans `.env` avec Docker), puis `set ADMIN_MDP=…` pour le script.

| ✔ | Test | Exigences | Comment | Preuve |
|---|---|---|---|---|
| ☐ | L'administrateur se connecte et arrive sur `/admin` ; un médecin ou un patient reçoit 403 sur `/api/admin/…` | G1, S3 | auto + navigateur | capture de `/admin` |
| ☐ | Créer un médecin (mot de passe provisoire affiché une fois), puis un patient avec son holter ; le médecin le voit dans sa liste | G2, G3 | navigateur (auto : refus des identifiants invalides ou déjà pris) | vidéo |
| ☐ | Retirer le médecin d'un patient : le médecin ne le voit plus ; le remettre | G4 | navigateur (auto : affectation, refus d'un compte non médecin) | captures avant / après |
| ☐ | Réinitialiser un mot de passe : l'ancien ne marche plus, le compte est débloqué, ses sessions sont fermées | G5 | auto + navigateur | capture |
| ☐ | Désactiver un compte : la personne est déconnectée et ne peut plus se connecter ; réactivé, son mot de passe marche à nouveau | G6 | auto + navigateur | capture |
| ☐ | Chaque action, exports compris, apparaît dans le journal d'audit | S10 | auto + navigateur | capture du journal |

## Données et pages

| ✔ | Test | Exigences | Comment | Preuve |
|---|---|---|---|---|
| ☐ | Un uplink du holter apparaît sur les deux pages en moins de 10 s | N1 | auto (mesure disponible en moins de 1 s, pages rafraîchies toutes les 5 s) + chronomètre avec le vrai holter | vidéo : moniteur série et page côte à côte |
| ☐ | Fichier NSR : le cœur bat à environ 90 BPM, en rouge vif | A1, A2 | manuel, PicoECG-Sim | vidéo |
| ☐ | Fichier SVTA ou IVR : la couleur et la vitesse du cœur changent | A2 | manuel, PicoECG-Sim | vidéo |
| ☐ | Simulateur arrêté : « holter muet », le cœur devient gris et s'arrête | M3, A2 | manuel (ou M. Bernard, patient virtuel muet 6 min toutes les 30 min) | capture + message Telegram du vrai holter |
| ☐ | Alerte critique : cliquer « Je prends en charge » dans Telegram ; le nom apparaît sur le message et sur la page médecin | T10 | manuel (auto avec un faux serveur : `tests/telegram.js`) | vidéo : téléphone et page côte à côte |
| ☐ | Alerte critique laissée sans réponse : un rappel arrive au bout de 5 min | T11 | manuel (auto : `tests/telegram.js`) | capture du téléphone |
| ☐ | `/statut` dans Telegram : tous les patients, par numéro | T12 | manuel (auto : `tests/telegram.js`) | capture du téléphone |
| ☐ | Historique : une période choisie (début, fin) affiche le BPM et les alertes | P3, P4 | auto + navigateur | capture |
| ☐ | RSSI, SNR et SF visibles sur les deux pages | P5 | auto + navigateur | captures |
| ☐ | « Export CSV » s'ouvre dans Excel (accents, virgule décimale) ; « Rapport PDF » tient sur une page A4 | M7 | auto (format, refus au-delà de 31 jours) + navigateur | le CSV et le PDF |
| ☐ | Le patient exporte ses propres données, pas celles d'un autre | P6, S3 | auto | sortie du script |
| ☐ | Un seuil modifié par le médecin passe de « envoyé » à « appliqué », et l'alarme de la carte change | M5 | manuel avec le vrai holter (auto pour un patient virtuel) | vidéo : page + moniteur série (ligne `S,…`) |
| ☐ | Avec 2 patients virtuels actifs, le médecin voit les cartes triées par gravité | D3, M2 | auto | capture de la liste |
| ☐ | Les pages s'affichent correctement sur téléphone | N4 | manuel : téléphone sur le même réseau, `http://<ip-du-PC>:1880/login` | captures |

## Interface locale (sujet, partie 5.1)

Avant : sketch à jour téléversé, holter branché en USB sur la Raspberry Pi, simulateur en marche.

| ✔ | Test | Comment | Preuve |
|---|---|---|---|
| ☐ | La fiche du patient affiche son ECG sous le cœur, « En direct », et la courbe défile | auto (250 mesures par seconde) + navigateur | vidéo |
| ☐ | Le BPM affiché sous l'ECG correspond au fichier rejoué par le simulateur | auto (présence) + navigateur | capture |
| ☐ | Une période choisie affiche l'ECG enregistré ; un clic montre le détail | auto + navigateur | capture |
| ☐ | RSSI et SNR visibles sur la même fiche | auto + navigateur | capture |
| ☐ | Un patient virtuel a un ECG simulé, au rythme de son cœur animé | auto (nombre de battements comparé au BPM) + navigateur | capture |
| ☐ | Pendant un envoi LoRa (une fois par minute), la courbe n'a pas de trou et « Mesures perdues » reste proche de 0 % | manuel | vidéo |
| ☐ | Câble USB débranché : « Holter débranché » ; rebranché : la courbe revient seule | manuel | vidéo |
| ☐ | Un autre patient reçoit 403 sur `/api/patients/<id>/ecg` | auto | sortie du script |

## Exigences complémentaires vérifiées par le script

| Exigences | Test |
|---|---|
| S2 | Cookie HttpOnly et SameSite=Strict ; jeton inventé refusé ; réponse du mot de passe provisoire non mise en cache |
| S3 | Le patient ne reçoit que sa fiche ; 403 sur l'historique d'un autre, sur les messages Telegram, sur les seuils, sur la prise en charge d'une alerte et sur la création de compte |
| C4 | Compte inexistant : même réponse qu'un vrai ; 20 essais ratés bloquent l'adresse ; 12 essais simultanés n'en font examiner que 5 ; en HTTPS, inventer une adresse ne contourne rien |
| S12 | Les cinq pages envoient une `Content-Security-Policy` sans `unsafe` pour les scripts, avec la bonne empreinte |
| S8 | Seuils dans le désordre ou hors de 30–220 refusés (400) |
| N3 | Historique de 24 h servi en moins de 1 s |
| N6 | Liste servie en moins de 1 s (à lancer avec 20 patients virtuels) |
| D2 | Manuel : onglet 2, « Test : holter inconnu » : ligne « Holter inconnu » dans le journal, aucune erreur |

## Résultat de référence

27 décembre 2026, avec l'ECG dans la fiche du patient (M8, P7), image 32 bits en émulation sur le PC, base neuve, signal simulé : **94 tests sur 94 réussis** (historique de 24 h en 117 ms, mesure disponible 0,7 s après sa réception). En HTTPS à travers Caddy : 90 sur 90 en mode `--rapide`. Sans `ADMIN_MDP` : 76 sur 76 en mode `--rapide`.

26 décembre 2026, avec le bot Telegram et la désactivation de compte (T10 à T12, S14, G6), image 32 bits en émulation sur le PC, base neuve, signal simulé : **91 tests sur 91 réussis** (historique de 24 h en 104 ms, mesure disponible 0,9 s après sa réception). En HTTPS à travers Caddy : 87 sur 87 en mode `--rapide`. Bot (`tests/telegram.js`, faux serveur Telegram) : **17 sur 17**. Une base de la version précédente a été mise à jour sans perte. Reste à essayer avec le vrai Telegram, sur la Pi.

26 décembre 2026, avec les améliorations de sécurité (C4, S11, S12, S13, T9), image 32 bits en émulation sur le PC, base neuve, signal simulé : **86 tests sur 86 réussis** (historique de 24 h en 136 ms, mesure disponible 1,3 s après sa réception). En HTTPS à travers Caddy : 82 sur 82 en mode `--rapide` (les essais depuis plusieurs adresses n'y sont pas simulables). Une base de la version précédente a été mise à jour sans perte.

26 décembre 2026, avec l'interface locale, image 32 bits en émulation sur le PC, base neuve, signal simulé : **73 tests sur 73 réussis** (ECG de 24 h relu en 941 ms, historique de 24 h en 145 ms, mesure disponible 0,6 s après sa réception). Reste à passer sur la Pi elle-même, avec la carte branchée.

26 décembre 2026, image 32 bits de la Raspberry Pi 2 (`docker/Dockerfile.pi32`), en émulation sur le PC, base neuve : **64 tests sur 64 réussis** (historique de 24 h en 119 ms, liste en 62 ms, mesure disponible 0,9 s après sa réception). Reste à passer sur la Pi elle-même.

15 décembre 2026, conteneur Docker d'essai (Node-RED 5, base neuve, 4 patients virtuels, `ADMIN_MDP` défini) : **63 tests sur 63 réussis** en mode `--rapide` (51 sur 51 sans `ADMIN_MDP`) ; la recette complète en compte 64 (52 sans `ADMIN_MDP`), le test du délai d'affichage étant sauté en mode rapide. Version précédente, Node-RED 4 local : 36 sur 36, historique de 24 h servi en 8 ms, liste de 21 patients en 6 ms, mesure disponible 0,4 à 0,8 s après sa réception. À refaire sur la machine de démonstration avant la soutenance.
