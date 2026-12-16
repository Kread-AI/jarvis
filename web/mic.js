// Cuts microphone sound into quarter-second pieces of 16-bit audio for Jarvis to transcribe.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Int16Array(4000);
    this.at = 0;
  }

  process([input]) {
    for (const sample of input[0] || []) {
      this.piece[this.at++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.at === this.piece.length) {
        this.port.postMessage(this.piece.buffer, [this.piece.buffer]);
        this.piece = new Int16Array(4000);
        this.at = 0;
      }
    }
    return true;
  }
}

registerProcessor("mic", Mic);
