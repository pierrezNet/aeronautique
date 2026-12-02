// Explications de la cadence à l'écran (moteur/cadence.js), en phrases : partagées par la carte
// du diagnostic (app.js) et le rapport (rapport.js).

import { T, langue, nombre } from './textes.js';

/** Lignes à afficher : liste de [classe CSS ou null, texte] */
export function lignesCadence(c, profil, diagnostic) {
    const lignes = [];
    const generation = c.multiplicateur > 1;
    // Génération d'images : tout ce qui suit porte sur les images affichées
    if (generation && c.fpsReels > 0) lignes.push([null, T.generationAffiches(c.multiplicateur, nombre(c.fpsReels), nombre(c.fpsAffiches))]);
    if (c.verrouFps !== null) {
        const inexact = () => T.verrouInexact(nombre(c.verrouFps), c.voisins.map(v => `${nombre(v.fps)} FPS`).join(langue === 'en' ? ' and ' : ' et '));
        if (c.verrouJamaisAtteint && c.generationInconnue) {
            // Sans savoir si la génération d'images est active, on ne peut pas conclure : en ×2, 82 est atteint
            lignes.push(['avertissement', T.verrouJamaisAtteintSansGeneration(nombre(c.verrouFps), nombre(c.fpsReels), nombre(c.fpsReels * 2))]);
            if (c.verrouProblematique) lignes.push(['alerte', inexact()]);
        } else if (c.verrouJamaisAtteint) {
            // Une limite jamais atteinte n'a aucun effet : inutile de discuter si elle tombe juste
            lignes.push(['alerte', T.verrouJamaisAtteint(nombre(c.verrouFps), nombre(c.fpsAffiches))]);
        } else if (c.verrouExact) lignes.push([null, T.verrouExact(nombre(c.verrouFps))]);
        else if (c.vrr) lignes.push([null, T.verrouVrr(nombre(c.verrouFps))]);
        else lignes.push(['alerte', inexact()]);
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
        const unite = generation ? T.parImageCalculee : T.parImage;
        lignes.push([null, quoi
            ? T.cibleSuperieure(nombre(s.fps), nombre(s.budgetMs), nombre(s.msActuel), quoi, nombre(s.ecartMs), unite)
            : T.cibleSuperieureFps(nombre(s.fps), nombre(s.budgetMs), nombre(s.msActuel), nombre(s.ecartMs), unite)]);
        if (s.proche) lignes.push(['conseil', T.cibleSuperieureProche]);
    }
    return lignes;
}
