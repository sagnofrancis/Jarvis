import { GoogleGenAI } from '@google/genai';
import { MODEL, LIVE_CONFIG } from './config.js';

const versBase64 = (octets) => btoa(String.fromCharCode(...octets));
const depuisBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function demarrerVoix({ code, executer, annulerAction, ecrire, fin, niveau }) {
  let session, flux, ferme = false, prochain = 0, enCours = 0, file = Promise.resolve();
  const annules = new Set();
  const sons = new Set();
  const idsActions = new Set();
  // Créés pendant le clic : nécessaire pour l'audio sur iPhone.
  const entree = new AudioContext();
  const sortie = new AudioContext();
  entree.resume();
  sortie.resume();
  // Niveaux sonores réels pour animer le noyau.
  const ecoute = entree.createAnalyser();
  const parole = sortie.createAnalyser();
  parole.connect(sortie.destination);
  const onde = new Uint8Array(512);
  const volume = (a) => {
    a.fftSize = 512;
    a.getByteTimeDomainData(onde);
    return Math.min(1, Math.sqrt(onde.reduce((t, v) => t + ((v - 128) / 128) ** 2, 0) / onde.length) * 4);
  };
  niveau(() => (ferme ? null : { parle: sons.size > 0, volume: volume(sons.size ? parole : ecoute) }));

  const couper = () => {
    for (const s of sons) s.stop();
    sons.clear();
    prochain = 0;
  };
  const arreter = (raison) => {
    if (ferme) return;
    ferme = true;
    flux?.getTracks().forEach((t) => t.stop());
    couper();
    entree.close();
    sortie.close();
    session?.close();
    fin(raison);
  };
  const jouer = (donnees) => {
    const o = depuisBase64(donnees);
    const pcm = new Int16Array(o.buffer, 0, o.length >> 1);
    const tampon = sortie.createBuffer(1, pcm.length, 24000);
    tampon.getChannelData(0).set(Float32Array.from(pcm, (v) => v / 32768));
    const source = sortie.createBufferSource();
    source.buffer = tampon;
    source.connect(parole);
    prochain = Math.max(prochain, sortie.currentTime);
    source.start(prochain);
    prochain += tampon.duration;
    sons.add(source);
    source.onended = () => sons.delete(source);
  };
  const recevoir = (msg) => {
    if (ferme) return;
    const c = msg.serverContent;
    if (c?.interrupted) couper();
    for (const p of c?.modelTurn?.parts ?? []) if (p.inlineData?.data) jouer(p.inlineData.data);
    if (c?.inputTranscription?.text) ecrire('vous', c.inputTranscription.text, true);
    if (c?.outputTranscription?.text) ecrire('jarvis', c.outputTranscription.text, true);
    for (const id of msg.toolCallCancellation?.ids ?? []) {
      annules.add(id);
      if (idsActions.has(id)) annulerAction();
    }
    if (msg.toolCall) {
      const appels = msg.toolCall.functionCalls;
      enCours++; // le micro est suspendu tant que l'outil n'a pas répondu
      file = file.then(async () => {
        const functionResponses = [];
        for (const f of appels) {
          if (ferme || annules.has(f.id)) continue;
          if (f.name === 'preparer_action') idsActions.add(f.id);
          const response = await executer(f.name, f.args);
          if (!annules.has(f.id)) functionResponses.push({ id: f.id, name: f.name, response });
        }
        if (!ferme && functionResponses.length) session?.sendToolResponse({ functionResponses });
      }).catch(() => arreter("Erreur pendant l'exécution d'un outil.")).finally(() => { enCours--; });
    }
    if (msg.goAway) ecrire('systeme', 'La session va bientôt se fermer.');
  };

  try {
    flux = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    const rep = await fetch('/.netlify/functions/token', { method: 'POST', headers: { 'x-access-code': code } });
    const corps = await rep.json().catch(() => ({}));
    if (!rep.ok) throw new Error(corps.erreur ?? `Erreur ${rep.status}`);
    const ai = new GoogleGenAI({ apiKey: corps.token, httpOptions: { apiVersion: 'v1alpha' } });
    session = await ai.live.connect({
      model: MODEL,
      config: LIVE_CONFIG,
      callbacks: {
        onmessage: recevoir,
        onerror: () => arreter('Erreur de connexion vocale.'),
        onclose: (e) => arreter(e.reason || 'Session terminée.'),
      },
    });
    if (ferme) { session.close(); return () => {}; }
    await entree.audioWorklet.addModule('/mic-worklet.js');
    const noeud = new AudioWorkletNode(entree, 'micro');
    noeud.port.onmessage = ({ data }) => {
      if (ferme || enCours) return;
      session.sendRealtimeInput({
        audio: { data: versBase64(new Uint8Array(data)), mimeType: `audio/pcm;rate=${entree.sampleRate}` },
      });
    };
    const micro = entree.createMediaStreamSource(flux);
    micro.connect(ecoute);
    micro.connect(noeud);
    noeud.connect(entree.destination); // sortie muette, garde le traitement actif
    if (document.hidden) arreter('Application en arrière-plan : micro coupé.');
  } catch (e) {
    arreter(e.message);
  }
  return () => arreter('Micro arrêté.');
}
