class Micro extends AudioWorkletProcessor {
  constructor() { super(); this.tampon = new Int16Array(2048); this.n = 0; }
  process(entrees) {
    const canal = entrees[0]?.[0];
    if (!canal) return true;
    for (const v of canal) {
      this.tampon[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === this.tampon.length) {
        this.port.postMessage(this.tampon.buffer.slice(0));
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('micro', Micro);
