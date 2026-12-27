#!/usr/bin/env python3
"""Mesures sur le vrai banc (rapport, « Mesures sur le banc »).

Charge des enregistrements dans le PicoECG-Sim, puis note ce que le holter répond sur son port USB :
BPM de chaque battement, alarmes, et ECG complet (mesures reçues, mesures perdues).
Fermer avant : l'application du simulateur et le moniteur série d'Arduino.

  python tests/banc-reel.py <dossier ecg-signals> <dossier de sortie>

Bibliothèque : pyserial (déjà présente dans le .venv du simulateur).
"""
import array, os, re, sys, time
import serial
from serial.tools import list_ports

# enregistrement, durée de mesure (s). SVTA : plus d'une minute, pour voir la vigilance puis l'alerte.
ESSAIS = [('NSR/sig-NSR-100m-0', 60), ('SVTA/sig-SVTA-207m-0', 75), ('NSR/sig-NSR-100m-0', 45),
          ('IVR/sig-IVR-207m-0', 60), ('AFL/sig-AFL-202m-1', 60)]
STABLE_S = 20                                   # le BPM est une moyenne sur 8 battements : on attend qu'elle se remplisse
ATTENTE_S = 900
RADIO = re.compile(r'not accepted: \w+|no_free_ch|Join accepted|keys_not_init|not_joined|invalid')


def trouver(vid):
    return next((p.device for p in list_ports.comports() if p.vid in vid), None)


def ouvrir():
    """Attend que le simulateur (Raspberry Pi) et la carte (Arduino) soient branchés et libres."""
    fin, avant = time.time() + ATTENTE_S, None
    while time.time() < fin:
        etat, ports = [], []
        for nom, vid in (('simulateur', (0x2E8A,)), ('holter', (0x2341, 0x2A03))):
            port = trouver(vid)
            try:
                if not port:
                    raise OSError('non branché')
                ports.append(serial.Serial(port, 115200, timeout=0.2 if nom == 'holter' else 3, write_timeout=5))
                etat.append(f'{nom} {port} : prêt')
            except OSError as e:
                m = str(e)
                etat.append(f"{nom} {port or ''} : " + ('occupé par un autre programme' if ', 5)' in m else 'à rebrancher' if ', 31)' in m else m))
        if len(ports) == 2:
            print(' | '.join(etat), flush=True)
            return ports
        for p in ports:
            p.close()
        if etat != avant:
            print(' | '.join(etat), flush=True)
            avant = etat
        time.sleep(2)
    sys.exit('Ports toujours indisponibles : essai abandonné.')


def commande(sim, octet, reponse):
    sim.reset_input_buffer()
    sim.write(octet)
    r = sim.read(1)
    if r != reponse:
        sys.exit(f'Simulateur : réponse {r!r} au lieu de {reponse!r} pour {octet!r}')


def charger(sim, fichier):
    v = array.array('H', (int(float(x)) for x in open(fichier).read().split()))
    if len(v) != 3600:
        sys.exit(f'{fichier} : {len(v)} valeurs au lieu de 3600')
    donnees = v.tobytes()
    commande(sim, b'L', b'l')
    for i in range(0, 7200, 512):
        sim.write(donnees[i:i + 512])
    sim.write(bytes([-sum(donnees) % 256]))
    if sim.read(1) != b'+':
        sys.exit('Simulateur : enregistrement refusé')
    commande(sim, b'R', b'r')


def analyser(lignes, stable=STABLE_S):
    """lignes : (secondes depuis le lancement, texte). BPM après stabilisation ; ECG et alarmes sur tout l'essai."""
    bpm, alarmes, radio, recues, perdues, suite, bornes = [], [], [], 0, 0, None, []
    for t, l in lignes:
        if re.fullmatch(r'B,\d+', l) and t >= stable:
            bpm.append(int(l[2:]))
        elif re.fullmatch(r'A,[0-3],[NHB],\d+', l):
            alarmes.append(f'{t:.0f} s : {l}')
        elif re.fullmatch(r'E,\d+(,\d+){5}', l):
            n = int(l.split(',')[1])
            if suite is not None and n > suite:
                perdues += n - suite
            suite, recues = n + 5, recues + 5
            bornes.append((t, n))
        elif RADIO.search(l):
            radio.append(RADIO.search(l).group())
    r = {'bpm': bpm, 'alarmes': alarmes, 'radio': radio, 'recues': recues, 'perdues': perdues, 'freq': None}
    if len(bornes) > 1 and bornes[-1][0] > bornes[0][0]:
        r['freq'] = (bornes[-1][1] - bornes[0][1]) / (bornes[-1][0] - bornes[0][0])
    return r


def main():
    dossier, sortie = sys.argv[1], sys.argv[2]
    os.makedirs(sortie, exist_ok=True)
    sim, holter = ouvrir()
    holter.write(b'E')
    bilan = [f"Mesures du {time.strftime('%d/%m/%Y à %H:%M')}, holter réel et PicoECG-Sim", '']
    for i, (nom, duree) in enumerate(ESSAIS, 1):
        charger(sim, os.path.join(dossier, nom + '.csv'))
        holter.reset_input_buffer()
        debut, lignes, tampon = time.time(), [], b''
        while time.time() - debut < STABLE_S + duree:
            tampon += holter.read(max(1, holter.in_waiting))
            *entieres, tampon = tampon.split(b'\n')
            t = time.time() - debut
            lignes += [(t, x.decode('ascii', 'replace').strip()) for x in entieres]
        r = analyser(lignes[1:])                # la première ligne peut être coupée
        court = os.path.basename(nom)[4:]
        with open(os.path.join(sortie, f'{i}-{court}.txt'), 'w', encoding='utf8') as f:
            # Seulement les lignes du holter : les messages de la bibliothèque radio peuvent contenir des identifiants
            f.writelines(f'{t:7.2f}  {l}\n' for t, l in lignes if re.fullmatch(r'[BASEG](,[\w-]+)*', l))
        b = r['bpm']
        texte = [f'{i}. {court}',
                 f'   BPM : moyenne {sum(b) / len(b):.1f}, de {min(b)} à {max(b)} ({len(b)} battements)' if b else '   BPM : aucun battement',
                 f"   Alarmes : {' ; '.join(r['alarmes']) or 'aucun changement'}",
                 f"   ECG : {r['recues']} mesures reçues, {r['perdues']} perdues, {r['freq'] or 0:.1f} par seconde",
                 f"   Radio : {', '.join(f'{m} x{r['radio'].count(m)}' for m in sorted(set(r['radio']))) or 'aucun message'}"]
        print('\n'.join(texte), flush=True)
        bilan += texte
    holter.write(b'e')
    with open(os.path.join(sortie, 'bilan.txt'), 'w', encoding='utf8') as f:
        f.write('\n'.join(bilan) + '\n')
    print('Terminé.')


if __name__ == '__main__':
    main()
