// The Things Network v3 : « Uplink payload formatter » (type Custom Javascript formatter)
// Trame du holter, port 1, 6 octets :
// [0] BPM moyen  [1] BPM min  [2] BPM max  [3] nb d'alertes  [4] niveau (0 à 3)  [5] version des seuils appliqués
function decodeUplink(input) {
  var b = input.bytes;
  if (input.fPort !== 1 || b.length < 5) {
    return { errors: ['Trame inattendue : port ' + input.fPort + ', ' + b.length + ' octet(s)'] };
  }
  var NIVEAUX = ['normal', 'vigilance', 'alerte', 'critique'];
  return {
    data: {
      bpm_moy: b[0], bpm_min: b[1], bpm_max: b[2],
      nb_alertes: b[3], niveau: b[4], niveau_texte: NIVEAUX[b[4]] || 'inconnu',
      cfg_ver: b.length > 5 ? b[5] : null
    }
  };
}
