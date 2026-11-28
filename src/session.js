// Une seule « intelligence » pour l'écrit et la voix : la session Gemini Live.
import { GoogleGenAI } from '@google/genai';
import { MODEL, liveConfig } from './config.js';

const versBase64 = (octets) => btoa(String.fromCharCode(...octets));
const depuisBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// À créer pendant un geste de l'utilisateur (nécessaire pour l'audio sur iPhone).
export function creerSession({ obtenirJeton, executer, annulerAction, ecrire, finTour, activite, etatMicro, fin }) {
  let session, ferme = false, prochain = 0, enCours = 0, file = Promise.resolve();
  let flux = null, noeud = null, source = null, generation = 0, repondreAVoix = false;
  const annules = new Set();
  const sons = new Set();
  const entree = new AudioContext();
  const sortie = new AudioContext();
  const ecoute = entree.createAnalyser();
  const parole = sortie.createAnalyser();
  parole.connect(sortie.destination);
  const onde = new Uint8Array(512);
  const volume = (a) => {
    a.fftSize = 512;
    a.getByteTimeDomainData(onde);
    return Math.min(1, Math.sqrt(onde.reduce((t, v) => t + ((v - 128) / 128) ** 2, 0) / onde.length) * 4);
  };

  const couper = () => {
    for (const s of sons) s.stop();
    sons.clear();
    prochain = 0;
  };
  const lacherMicro = () => {
    generation++;
    flux?.getTracks().forEach((t) => t.stop());
    source?.disconnect();
    noeud?.disconnect();
    if (noeud) noeud.port.onmessage = null;
    const etait = Boolean(flux);
    flux = noeud = source = null;
    return etait;
  };
  const fermer = (raison) => {
    if (ferme) return;
    ferme = true;
    lacherMicro();
    couper();
    entree.close();
    sortie.close();
    session?.close();
    etatMicro(false);
    fin(raison);
  };
  const jouer = (donnees) => {
    if (!repondreAVoix) return; // à l'écrit, la réponse s'affiche sans son
    const o = depuisBase64(donnees);
    const pcm = new Int16Array(o.buffer, 0, o.length >> 1);
    const tampon = sortie.createBuffer(1, pcm.length, 24000);
    tampon.getChannelData(0).set(Float32Array.from(pcm, (v) => v / 32768));
    const s = sortie.createBufferSource();
    s.buffer = tampon;
    s.connect(parole);
    prochain = Math.max(prochain, sortie.currentTime);
    s.start(prochain);
    prochain += tampon.duration;
    sons.add(s);
    s.onended = () => sons.delete(s);
  };
  const recevoir = (msg) => {
    if (ferme) return;
    const c = msg.serverContent;
    if (c?.interrupted) couper();
    for (const p of c?.modelTurn?.parts ?? []) if (p.inlineData?.data) jouer(p.inlineData.data);
    if (c?.inputTranscription?.text) ecrire('vous', c.inputTranscription.text, true);
    if (c?.outputTranscription?.text) { activite(false); ecrire('sasuke', c.outputTranscription.text, true); }
    if (c?.turnComplete) { activite(false); finTour(); }
    for (const id of msg.toolCallCancellation?.ids ?? []) {
      annules.add(id);
      annulerAction(id);
    }
    if (msg.toolCall) {
      const appels = msg.toolCall.functionCalls;
      enCours++; // le micro est suspendu tant que l'outil n'a pas répondu
      file = file.then(async () => {
        const functionResponses = [];
        for (const f of appels) {
          if (ferme || annules.has(f.id)) continue;
          const response = await executer(f.name, f.args, () => !ferme && !annules.has(f.id), f.id);
          if (!annules.has(f.id)) functionResponses.push({ id: f.id, name: f.name, response });
        }
        if (!ferme && functionResponses.length) session.sendToolResponse({ functionResponses });
      }).catch(() => fermer("Erreur pendant l'exécution d'une demande.")).finally(() => { enCours--; });
    }
  };

  const pret = (async () => {
    const { token, reel } = await obtenirJeton();
    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
    const ouverte = await ai.live.connect({
      model: MODEL,
      config: liveConfig(reel),
      callbacks: {
        onmessage: recevoir,
        onerror: () => fermer('Erreur de connexion.'),
        onclose: (e) => fermer(e.reason || ''),
      },
    });
    if (ferme) { ouverte.close(); throw new Error('Session fermée.'); }
    session = ouverte;
  })();
  pret.catch((e) => fermer(e.message));

  async function activerMicro() {
    const tour = ++generation;
    const perime = () => ferme || tour !== generation;
    repondreAVoix = true;
    entree.resume();
    sortie.resume();
    etatMicro(true);
    let nouveau;
    try {
      nouveau = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      await pret;
      if (!perime()) await entree.audioWorklet.addModule('/mic-worklet.js');
      if (perime() || document.hidden) {
        nouveau.getTracks().forEach((t) => t.stop());
        if (!perime()) couperMicro();
        return;
      }
      flux = nouveau;
      noeud = new AudioWorkletNode(entree, 'micro');
      noeud.port.onmessage = ({ data }) => {
        if (ferme || enCours) return;
        session.sendRealtimeInput({
          audio: { data: versBase64(new Uint8Array(data)), mimeType: `audio/pcm;rate=${entree.sampleRate}` },
        });
      };
      source = entree.createMediaStreamSource(flux);
      source.connect(ecoute);
      source.connect(noeud);
      noeud.connect(entree.destination); // sortie muette, garde le traitement actif
    } catch (e) {
      nouveau?.getTracks().forEach((t) => t.stop());
      if (!perime()) {
        couperMicro();
        ecrire('systeme', e.name === 'NotAllowedError' ? 'Micro refusé : autorisez-le dans le navigateur.' : e.message);
      }
    }
  }
  function couperMicro() {
    if (lacherMicro() && !ferme) session?.sendRealtimeInput({ audioStreamEnd: true });
    repondreAVoix = false;
    couper();
    etatMicro(false);
  }

  return {
    activerMicro,
    couperMicro,
    async envoyerTexte(texte) {
      couper();
      await pret;
      if (ferme) throw new Error('Session fermée. Renvoyez votre message.');
      session.sendRealtimeInput({ text: texte });
    },
    niveau: () => (ferme || (!flux && !sons.size) ? null : { parle: sons.size > 0, volume: volume(sons.size ? parole : ecoute) }),
    fermer: () => fermer(''),
  };
}
