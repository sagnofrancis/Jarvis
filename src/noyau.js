// Noyau animé : sphère de points et anneaux. Dessin original.
const TEINTES = { veille: 255, ecoute: 160, parle: 285, recherche: 45, confirmation: 25 };
const LEGENDES = { veille: 'En veille', ecoute: "À l'écoute", parle: 'Réponse en cours',
  recherche: 'Recherche en cours', confirmation: 'Confirmation requise' };

export function creerNoyau(toile, etatPrioritaire) {
  const c = toile.getContext('2d');
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const points = Array.from({ length: 320 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 320, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  let lire = () => null, volume = 0, precedent = '';

  function dessiner(ms) {
    const t = calme.matches ? 0 : ms / 1000;
    const son = lire();
    const etat = etatPrioritaire() ?? (son ? (son.parle ? 'parle' : 'ecoute') : 'veille');
    if (etat !== precedent) {
      precedent = etat;
      document.getElementById('legende').textContent = LEGENDES[etat];
    }
    volume += ((calme.matches ? 0 : son?.volume ?? 0) - volume) * 0.2;
    const d = devicePixelRatio || 1, l = toile.clientWidth, h = toile.clientHeight;
    if (toile.width !== Math.round(l * d) || toile.height !== Math.round(h * d)) {
      toile.width = Math.round(l * d);
      toile.height = Math.round(h * d);
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, l, h);
    c.translate(l / 2, h / 2);
    const R = Math.min(l, h) * 0.28 * (1 + 0.02 * Math.sin(t * 2) + volume * 0.18);
    const teinte = TEINTES[etat];
    const halo = c.createRadialGradient(0, 0, 0, 0, 0, R * 1.7);
    halo.addColorStop(0, `hsla(${teinte},100%,70%,${0.5 + volume * 0.4})`);
    halo.addColorStop(0.3, `hsla(${teinte},100%,55%,.18)`);
    halo.addColorStop(1, 'transparent');
    c.fillStyle = halo;
    c.fillRect(-l / 2, -h / 2, l, h);
    const rot = t * (etat === 'recherche' ? 1.4 : 0.25);
    for (const [x, y, z] of points) {
      const X = x * Math.cos(rot) + z * Math.sin(rot), Z = z * Math.cos(rot) - x * Math.sin(rot);
      const k = R * (1 + volume * 0.25 * Math.sin(y * 9 + t * 8));
      c.fillStyle = `hsla(${teinte},100%,75%,${0.25 + (Z + 1) * 0.35})`;
      c.beginPath();
      c.arc(X * k, y * k, 0.8 + (Z + 1) * 0.8, 0, 7);
      c.fill();
    }
    [[1.28, 0.5, 1.2], [1.45, -0.3, 2], [1.6, 0.15, 0.7]].forEach(([taille, vitesse, arc], i) => {
      c.strokeStyle = `hsla(${teinte},100%,65%,${0.55 - i * 0.13})`;
      c.lineWidth = 2 - i * 0.4;
      for (let n = 0; n < 3; n++) {
        const debut = t * vitesse + n * 2.094;
        c.beginPath();
        c.arc(0, 0, R * taille, debut, debut + arc);
        c.stroke();
      }
    });
    requestAnimationFrame(dessiner);
  }
  requestAnimationFrame(dessiner);
  return { brancher: (f) => { lire = f; } };
}
