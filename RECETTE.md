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
| ☐ | 5 mauvais mots de passe bloquent le compte 5 min | C4 | auto | sortie du script |
| ☐ | Changer son mot de passe : l'actuel est exigé, puis la connexion marche avec le nouveau | S11 | auto + navigateur (bouton « Mot de passe ») | capture de la fenêtre |

## Administration

Avant : `ADMIN_MDP` rempli (dans `.env` avec Docker), puis `set ADMIN_MDP=…` pour le script.

| ✔ | Test | Exigences | Comment | Preuve |
|---|---|---|---|---|
| ☐ | L'administrateur se connecte et arrive sur `/admin` ; un médecin ou un patient reçoit 403 sur `/api/admin/…` | G1, S3 | auto + navigateur | capture de `/admin` |
| ☐ | Créer un médecin (mot de passe provisoire affiché une fois), puis un patient avec son holter ; le médecin le voit dans sa liste | G2, G3 | navigateur (auto : refus des identifiants invalides ou déjà pris) | vidéo |
| ☐ | Retirer le médecin d'un patient : le médecin ne le voit plus ; le remettre | G4 | navigateur (auto : affectation, refus d'un compte non médecin) | captures avant / après |
| ☐ | Réinitialiser un mot de passe : l'ancien ne marche plus, le compte est débloqué, ses sessions sont fermées | G5 | auto + navigateur | capture |
| ☐ | Chaque action, exports compris, apparaît dans le journal d'audit | S10 | auto + navigateur | capture du journal |

## Données et pages

| ✔ | Test | Exigences | Comment | Preuve |
|---|---|---|---|---|
| ☐ | Un uplink du holter apparaît sur les deux pages en moins de 10 s | N1 | auto (mesure disponible en moins de 1 s, pages rafraîchies toutes les 5 s) + chronomètre avec le vrai holter | vidéo : moniteur série et page côte à côte |
| ☐ | Fichier NSR : le cœur bat à environ 90 BPM, en rouge vif | A1, A2 | manuel, PicoECG-Sim | vidéo |
| ☐ | Fichier SVTA ou IVR : la couleur et la vitesse du cœur changent | A2 | manuel, PicoECG-Sim | vidéo |
| ☐ | Simulateur arrêté : « holter muet », le cœur devient gris et s'arrête | M3, A2 | manuel (ou M. Bernard, patient virtuel muet 6 min toutes les 30 min) | capture + message Telegram du vrai holter |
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
| ☐ | `/local` affiche « En direct » et la courbe défile | auto (250 mesures par seconde) + navigateur | vidéo |
| ☐ | Le BPM de `/local` correspond au fichier rejoué par le simulateur | auto (présence) + navigateur | capture |
| ☐ | Une période choisie affiche l'ECG enregistré ; un clic montre le détail | auto + navigateur | capture |
| ☐ | RSSI et SNR visibles sur `/local` | auto + navigateur | capture |
| ☐ | Pendant un envoi LoRa (une fois par minute), la courbe n'a pas de trou et « Mesures perdues » reste proche de 0 % | manuel | vidéo |
| ☐ | Câble USB débranché : « Holter débranché » ; rebranché : la courbe revient seule | manuel | vidéo |
| ☐ | Un autre patient reçoit 403 sur `/api/local/…` | auto | sortie du script |

## Exigences complémentaires vérifiées par le script

| Exigences | Test |
|---|---|
| S2 | Cookie HttpOnly et SameSite=Strict ; jeton inventé refusé ; réponse du mot de passe provisoire non mise en cache |
| S3 | Le patient ne reçoit que sa fiche ; 403 sur l'historique d'un autre, sur les messages Telegram, sur les seuils et sur la création de compte |
| S8 | Seuils dans le désordre ou hors de 30–220 refusés (400) |
| N3 | Historique de 24 h servi en moins de 1 s |
| N6 | Liste servie en moins de 1 s (à lancer avec 20 patients virtuels) |
| D2 | Manuel : onglet 2, « Test : holter inconnu » : ligne « Holter inconnu » dans le journal, aucune erreur |

## Résultat de référence

26 décembre 2026, avec l'interface locale, image 32 bits en émulation sur le PC, base neuve, signal simulé : **73 tests sur 73 réussis** (ECG de 24 h relu en 941 ms, historique de 24 h en 145 ms, mesure disponible 0,6 s après sa réception). Reste à passer sur la Pi elle-même, avec la carte branchée.

26 décembre 2026, image 32 bits de la Raspberry Pi 2 (`docker/Dockerfile.pi32`), en émulation sur le PC, base neuve : **64 tests sur 64 réussis** (historique de 24 h en 119 ms, liste en 62 ms, mesure disponible 0,9 s après sa réception). Reste à passer sur la Pi elle-même.

15 décembre 2026, conteneur Docker d'essai (Node-RED 5, base neuve, 4 patients virtuels, `ADMIN_MDP` défini) : **63 tests sur 63 réussis** en mode `--rapide` (51 sur 51 sans `ADMIN_MDP`) ; la recette complète en compte 64 (52 sans `ADMIN_MDP`), le test du délai d'affichage étant sauté en mode rapide. Version précédente, Node-RED 4 local : 36 sur 36, historique de 24 h servi en 8 ms, liste de 21 patients en 6 ms, mesure disponible 0,4 à 0,8 s après sa réception. À refaire sur la machine de démonstration avant la soutenance.
