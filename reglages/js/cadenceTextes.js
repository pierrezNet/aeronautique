// Explications de la cadence à l'écran (moteur/cadence.js), en phrases : partagées par la carte
// du diagnostic (app.js) et le rapport (rapport.js).

import { T, langue, nombre } from './textes.js';

/** Lignes à afficher : liste de [classe CSS ou null, texte] */
export function lignesCadence(c, profil, diagnostic) {
    const lignes = [];
    if (c.verrouFps !== null) {
        // Une limite jamais atteinte n'a aucun effet : inutile de discuter si elle tombe juste
        if (c.verrouJamaisAtteint) lignes.push(['alerte', T.verrouJamaisAtteint(nombre(c.verrouFps), nombre(c.fpsReels))]);
        else if (c.verrouExact) lignes.push([null, T.verrouExact(nombre(c.verrouFps))]);
        else if (c.vrr) lignes.push([null, T.verrouVrr(nombre(c.verrouFps))]);
        else lignes.push(['alerte', T.verrouInexact(nombre(c.verrouFps), c.voisins.map(v => `${nombre(v.fps)} FPS`).join(langue === 'en' ? ' and ' : ' et '))]);
    }
    // VRR inconnu : la question à régler avant de choisir un sous-multiple
    if (profil.vrrInconnu) lignes.push(['avertissement', T.vrrVerifier]);
    if (c.mesureBloqueeParVerrou) {
        lignes.push(['alerte', T.mesureBloquee]);
    } else if (c.cibleConseillee) {
        const cible = profil.vrrInconnu ? T.cibleSansVrr : T.cibleConseillee;
        lignes.push(['conseil', cible(nombre(c.cibleConseillee.fps), c.cibleConseillee.diviseur)]);
    } else if (!c.vrr) {
        lignes.push([null, T.cibleSansMesure]);
    }
    // Pourquoi pas la valeur juste au-dessus : le temps par image qu'elle demande, et l'écart
    const s = c.cibleSuperieure;
    if (s) {
        const quoi = s.source === 'mesure' && T.fils[diagnostic.fil] ? T.votre(T.fils[diagnostic.fil]) : null;
        lignes.push([null, quoi
            ? T.cibleSuperieure(nombre(s.fps), nombre(s.budgetMs), nombre(s.msActuel), quoi, nombre(s.ecartMs))
            : T.cibleSuperieureFps(nombre(s.fps), nombre(s.budgetMs), nombre(s.msActuel), nombre(s.ecartMs))]);
        if (s.proche) lignes.push(['conseil', T.cibleSuperieureProche]);
    }
    return lignes;
}
