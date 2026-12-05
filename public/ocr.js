import { parseReading } from './ledger.js';

let workerPromise;
let generation = 0;

function createOCR() {
  return globalThis.Tesseract.createWorker('eng', 1, {
    workerPath: new URL('./vendor/worker.min.js', import.meta.url).href,
    corePath: new URL('./vendor', import.meta.url).href,
    langPath: new URL('./vendor', import.meta.url).href,
    workerBlobURL: false
  }).then(async worker => {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789.,',
      tessedit_pageseg_mode: '7'
    });
    return worker;
  });
}

export async function readMeter(blob) {
  const gen = ++generation;
  try {
    workerPromise ??= createOCR();
    const worker = await workerPromise;
    const {data} = await worker.recognize(blob);
    if (gen !== generation) return {reading: null, confidence: 0};
    const reading = parseReading(data.text.trim());
    if (reading === null || data.confidence < 65) {
      return {reading: null, confidence: data.confidence};
    }
    return {reading, confidence: data.confidence};
  } catch {
    workerPromise = undefined;
    return {reading: null, confidence: 0};
  }
}
