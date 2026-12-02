// Tests des modules du moteur (fonctions pures), un bloc par module.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { base } from './base.js';
import { familleGpu } from '../js/moteur/materiel.js';
import { analyserCadence, sousMultiples } from '../js/moteur/cadence.js';
import { diagnostiquer } from '../js/moteur/diagnostic.js';
import { evaluerGeneration } from '../js/moteur/generationImages.js';
import { tableauReglages } from '../js/moteur/recommandations.js';

const famille = nom => familleGpu(nom, base.materiel);

describe('materiel : famille de la carte graphique', () => {
    test('modèles NVIDIA reconnus, casse et espaces indifférents', () => {
        assert.equal(famille('RTX 5060 Ti').id, 'rtx-50');
        assert.equal(famille('geforce rtx4070 super').id, 'rtx-40');
        assert.equal(famille('RTX 3080').id, 'rtx-30');
        assert.equal(famille('RTX 2060').id, 'rtx-20');
        assert.equal(famille('GTX 1080 Ti').id, 'gtx');
    });

    test('AMD reconnu ; modèle inconnu ou vide : null', () => {
        assert.equal(famille('Radeon RX 7800 XT').id, 'amd-radeon');
        assert.equal(famille('Intel Arc A770'), null);
        assert.equal(famille(''), null);
        assert.equal(famille(undefined), null);
    });
});

describe('cadence : sous-multiples et verrou', () => {
    test('sous-multiples de 165 Hz jusqu\'à 24 FPS', () => {
        assert.deepEqual(sousMultiples(165).map(c => c.fps), [165, 82.5, 55, 41.25, 33, 27.5]);
        assert.deepEqual(sousMultiples(60).map(c => c.fps), [60, 30]);
    });

    test('verrou exact (55 à 165 Hz) : rien à signaler', () => {
        const c = analyserCadence({ frequenceHz: 165, verrouFps: 55 });
        assert.equal(c.verrouExact, true);
        assert.equal(c.verrouProblematique, false);
    });

    test('verrou inexact avec VRR : sans conséquence', () => {
        const c = analyserCadence({ frequenceHz: 165, vrr: true, verrouFps: 41 });
        assert.equal(c.verrouExact, false);
        assert.equal(c.verrouProblematique, false);
    });

    test('cible conseillée sans VRR : le plus haut sous-multiple réellement tenu', () => {
        assert.equal(analyserCadence({ frequenceHz: 165, fpsReels: 50 }).cibleConseillee.fps, 41.25);
        assert.equal(analyserCadence({ frequenceHz: 165, fpsReels: 60 }).cibleConseillee.fps, 55);
        assert.equal(analyserCadence({ frequenceHz: 144, fpsReels: 75 }).cibleConseillee.fps, 72);
        assert.equal(analyserCadence({ frequenceHz: 165, fpsReels: 20 }).cibleConseillee, null);
        // Avec VRR, pas de sous-multiple imposé
        assert.equal(analyserCadence({ frequenceHz: 165, vrr: true, fpsReels: 50 }).cibleConseillee, null);
    });

    test('FPS mesurés au niveau du verrou : capacité inconnue, pas de cible conseillée', () => {
        const c = analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 41 });
        assert.equal(c.mesureBloqueeParVerrou, true);
        assert.equal(c.cibleConseillee, null);
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 40.5 }).mesureBloqueeParVerrou, true);
        // Nettement sous le verrou : la machine n'atteint pas 41, la mesure vaut
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 36 }).cibleConseillee.fps, 33);
        // Mesure au-dessus du verrou (verrou retiré pour mesurer) : cible proposée
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 58 }).cibleConseillee.fps, 55);
    });

    test('fréquence absente : analyse impossible', () => {
        assert.equal(analyserCadence({ frequenceHz: undefined }).valide, false);
    });
});

describe('diagnostic du goulot', () => {
    test('mémoire vidéo à 90 % ou plus : goulot vram, prioritaire sur le libellé', () => {
        const d = diagnostiquer({ vramGo: 8 }, { vramUtiliseeGo: 7.6, limite: 'gpu' });
        assert.equal(d.goulot, 'vram');
        assert.equal(d.confiance, 'mesure');
    });

    test('libellé affiché : main thread → processeur, fil principal', () => {
        assert.deepEqual(diagnostiquer({}, { limite: 'main-thread' }), { goulot: 'cpu', fil: 'principal', confiance: 'mesure', tauxVram: null });
        assert.equal(diagnostiquer({}, { limite: 'rendu' }).fil, 'rendu');
        assert.equal(diagnostiquer({}, { limite: 'gpu' }).goulot, 'gpu');
    });

    test('sans libellé, le fil le plus lent l\'emporte', () => {
        assert.equal(diagnostiquer({}, { msPrincipal: 22, msGpu: 14 }).goulot, 'cpu');
        assert.equal(diagnostiquer({}, { msPrincipal: 12, msGpu: 19 }).goulot, 'gpu');
        // Un seul temps ne permet pas de comparer
        assert.equal(diagnostiquer({}, { msGpu: 19 }).goulot, 'indetermine');
    });

    test('capture PresentMon : utilisée après l\'affichage du simulateur, avant les symptômes', () => {
        assert.deepEqual(diagnostiquer({}, { capture: { goulotEstime: 'cpu' } }, ['chute-nuages'], base.symptomes),
            { goulot: 'cpu', fil: null, confiance: 'capture', tauxVram: null });
        // Le libellé du simulateur l'emporte sur la capture
        assert.equal(diagnostiquer({}, { limite: 'gpu', capture: { goulotEstime: 'cpu' } }).goulot, 'gpu');
        // Capture indéterminée : on passe aux symptômes
        assert.equal(diagnostiquer({}, { capture: { goulotEstime: 'indetermine' } }, ['chute-nuages'], base.symptomes).confiance, 'symptomes');
    });

    test('sans mesure : symptômes, et égalité = indéterminé', () => {
        const d = diagnostiquer({}, {}, ['chute-nuages'], base.symptomes);
        assert.deepEqual([d.goulot, d.confiance], ['gpu', 'symptomes']);
        // chute-villes (cpu, vram) + chute-nuages (gpu) : cpu 1, vram 1, gpu 1 → égalité
        assert.equal(diagnostiquer({}, {}, ['chute-villes', 'chute-nuages'], base.symptomes).goulot, 'indetermine');
        assert.deepEqual(diagnostiquer(), { goulot: 'indetermine', fil: null, confiance: 'aucune', tauxVram: null });
    });
});

describe('génération d\'images', () => {
    const evaluer = (gpu, fpsReels, profil = { simulateur: '2024' }, goulot = 'cpu') =>
        evaluerGeneration({ profil, famille: famille(gpu), fpsReels, goulot });

    test('indisponible avant les RTX 40, inconnue si la carte n\'est pas reconnue', () => {
        assert.equal(evaluer('RTX 3080', 60).avis, 'indisponible');
        assert.equal(evaluer('Carte mystère', 60).avis, 'gpu-inconnu');
    });

    test('seuil d\'environ 40 FPS réels', () => {
        assert.equal(evaluer('RTX 4070', 30).avis, 'deconseillee');
        assert.equal(evaluer('RTX 4070', 36).avis, 'juste-sous-seuil');
        assert.equal(evaluer('RTX 4070', 40).avis, 'possible');
        assert.equal(evaluer('RTX 4070', null).avis, 'mesure-requise');
    });

    test('mémoire vidéo saturée : déconseillée', () => {
        assert.equal(evaluer('RTX 4070', 60, { simulateur: '2024' }, 'vram').avis, 'deconseillee-vram');
    });

    test('multi-génération : RTX 50 dans MSFS 2024 seulement', () => {
        assert.equal(evaluer('RTX 5060 Ti', 50).multiDisponible, true);
        assert.equal(evaluer('RTX 4090', 50).multiDisponible, false);
        assert.equal(evaluer('RTX 5060 Ti', 50, { simulateur: '2020', directx: 'dx12' }).multiDisponible, false);
    });

    test('MSFS 2020 en DX11 : indisponible (prérequis DX12 à vérifier)', () => {
        assert.equal(evaluer('RTX 4070', 60, { simulateur: '2020', directx: 'dx11' }).avis, 'dx11');
    });
});

describe('tableau des réglages', () => {
    test('seulement les réglages du simulateur choisi (et communs)', () => {
        const ids = tableauReglages(base.parametres, '2024', 'cpu').map(l => l.id);
        assert.ok(ids.includes('tlod-2024') && ids.includes('nuages-volumetriques'));
        assert.ok(!ids.some(id => id.endsWith('-2020')));
    });

    test('goulot processeur : le niveau de détail du terrain en tête ; carte graphique : l\'échelle de rendu', () => {
        assert.equal(tableauReglages(base.parametres, '2024', 'cpu')[0].id, 'tlod-2024');
        assert.equal(tableauReglages(base.parametres, '2024', 'gpu')[0].id, 'echelle-rendu-2024');
        assert.equal(tableauReglages(base.parametres, '2024', 'vram')[0].id, 'tlod-2024');
    });

    test('valeur de départ propre au goulot, textes bilingues', () => {
        const ligne = tableauReglages(base.parametres, '2024', 'cpu').find(l => l.id === 'echelle-rendu-2024');
        assert.match(ligne.depart.fr, /Inutile/);
        assert.ok(ligne.depart.en.length > 0);
    });

    test('une entrée obsolète disparaît du tableau', () => {
        const parametres = base.parametres.map(p => (p.id === 'tlod-2024' ? { ...p, statut: 'obsolete' } : p));
        assert.ok(!tableauReglages(parametres, '2024', 'cpu').some(l => l.id === 'tlod-2024'));
    });
});

describe('mesures recopiées de l\'affichage', () => {
    test('ligne « GPU Mem » : utilisée et totale, formats variés', async () => {
        const { lireMemoireVideo } = await import('../js/moteur/mesures.js');
        assert.deepEqual(lireMemoireVideo('GPU Mem: 6.869GB/14.926GB'), { utiliseeGo: 6.869, totaleGo: 14.926 });
        assert.deepEqual(lireMemoireVideo('6,9 / 14,9'), { utiliseeGo: 6.9, totaleGo: 14.9 });
        assert.deepEqual(lireMemoireVideo('6.9 Go'), { utiliseeGo: 6.9, totaleGo: null });
        assert.deepEqual(lireMemoireVideo('7034 MB'), { utiliseeGo: 6.869, totaleGo: null });
        // Saisie inversée : on ne garde que la première valeur
        assert.deepEqual(lireMemoireVideo('14,9 / 6,9'), { utiliseeGo: 14.9, totaleGo: null });
        assert.equal(lireMemoireVideo(''), null);
        assert.equal(lireMemoireVideo('rien'), null);
    });

    test('mémoire totale affichée prioritaire sur la capacité commerciale de la carte', () => {
        // 14 Go utilisés : 87,5 % d'une carte « 16 Go », mais 94 % des 14,9 Go réellement disponibles
        assert.equal(diagnostiquer({ vramGo: 16 }, { vramUtiliseeGo: 14 }).goulot, 'indetermine');
        assert.equal(diagnostiquer({ vramGo: 16 }, { vramUtiliseeGo: 14, vramTotaleGo: 14.9 }).goulot, 'vram');
    });

    test('capture réelle d\'un utilisateur (MSFS 2020) : limité par le thread principal', () => {
        // MainThread 41,1 ms, RdrThread 4,8 ms, GPU 14,0 ms, GPU Mem 6.869/14.926 Go, 20,2 FPS
        const d = diagnostiquer({ vramGo: 16 }, { limite: 'main-thread', msPrincipal: 41.1, msRendu: 4.8, msGpu: 14, vramUtiliseeGo: 6.869, vramTotaleGo: 14.926 });
        assert.deepEqual([d.goulot, d.fil, d.confiance], ['cpu', 'principal', 'mesure']);
        assert.equal(Math.round(d.tauxVram * 100), 46);
    });
});

// Retour d'utilisateur : 165 Hz sans VRR, limite à 82, 35,9 FPS réels, limité par le thread principal à 25,1 ms
describe('cadence : expliquer la cible et la limite', () => {
    test('sans génération d\'images : limite jamais atteinte, sans effet, pas signalée comme inexacte', () => {
        const c = analyserCadence({ frequenceHz: 165, verrouFps: 82, fpsReels: 35.9, multiplicateur: 1 });
        assert.equal(c.verrouJamaisAtteint, true);
        assert.equal(c.verrouProblematique, false);
        assert.equal(c.cibleConseillee.fps, 33);
        // Limite atteinte (FPS collés), ou à moins de 15 % : pas « jamais atteinte »
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 41, multiplicateur: 1 }).verrouJamaisAtteint, false);
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 41, fpsReels: 36, multiplicateur: 1 }).verrouJamaisAtteint, false);
    });

    test('génération d\'images inconnue : on ne conclut pas, la limite inexacte reste signalée', () => {
        const c = analyserCadence({ frequenceHz: 165, verrouFps: 82, fpsReels: 35.9 });
        assert.equal(c.generationInconnue, true);
        assert.equal(c.verrouJamaisAtteint, true);
        assert.equal(c.verrouProblematique, true);
    });

    test('génération d\'images ×2 (retour d\'utilisateur) : limite et cible portent sur les images affichées', () => {
        const c = analyserCadence({ frequenceHz: 165, verrouFps: 82, fpsReels: 35.9, msLimitant: 25.1, multiplicateur: 2 });
        assert.equal(c.fpsAffiches, 71.8);
        // 82 est à moins de 15 % de 71,8 : atteinte selon les moments, inexacte (82,5 juste au-dessus)
        assert.equal(c.verrouJamaisAtteint, false);
        assert.equal(c.verrouProblematique, true);
        assert.equal(c.cibleConseillee.fps, 55);
        // 82,5 affichées en ×2 : 41,25 calculées, soit 24,24 ms par image calculée
        assert.equal(c.cibleSuperieure.fps, 82.5);
        assert.equal(c.cibleSuperieure.budgetMs, 24.24);
        assert.equal(c.cibleSuperieure.ecartMs, 0.86);
        // FPS affichés collés à la limite : mesure bloquée
        assert.equal(analyserCadence({ frequenceHz: 165, verrouFps: 82, fpsReels: 41, multiplicateur: 2 }).mesureBloqueeParVerrou, true);
    });

    test('valeur juste au-dessus : temps par image demandé et écart, d\'après le thread limitant', () => {
        const s = analyserCadence({ frequenceHz: 165, fpsReels: 35.9, msLimitant: 25.1, multiplicateur: 1 }).cibleSuperieure;
        assert.equal(s.fps, 41.25);
        assert.equal(s.budgetMs, 24.24);
        assert.equal(s.msActuel, 25.1);
        assert.equal(s.source, 'mesure');
        assert.equal(s.ecartMs, 0.86);
        assert.equal(s.proche, true);
    });

    test('sans temps mesuré : écart déduit des FPS réels ; loin de la cible : pas « à portée »', () => {
        const s = analyserCadence({ frequenceHz: 165, fpsReels: 35.9 }).cibleSuperieure;
        assert.equal(s.source, 'fps');
        assert.equal(s.msActuel, 27.86);
        assert.equal(s.proche, false);
        // Déjà à la fréquence de l'écran, ou avec VRR : rien au-dessus à expliquer
        assert.equal(analyserCadence({ frequenceHz: 60, fpsReels: 75 }).cibleSuperieure, null);
        assert.equal(analyserCadence({ frequenceHz: 165, vrr: true, fpsReels: 35.9 }).cibleSuperieure, null);
    });
});
