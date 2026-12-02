// Riduce un'immagine scelta dal telefono a un piccolo logo (al massimo 128×128) salvato dentro i dati del conto,
// così resta disponibile offline e sincronizzato nel foglio Google senza dipendere da link esterni.
// Toglie anche i bordi vuoti (tipici degli screenshot) prima di ridimensionare.
export async function immagineALogo(file: File, lato = 128): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Immagine non leggibile'));
      i.src = url;
    });
    const { x, y, w, h } = ritaglioBordi(img);
    const scala = Math.min(1, lato / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scala)), ch = Math.max(1, Math.round(h * scala));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, w, h, 0, 0, cw, ch);
    let dati = canvas.toDataURL('image/webp', 0.85);
    if (!dati.startsWith('data:image/webp')) dati = canvas.toDataURL('image/png');
    // Le celle di Google Sheets hanno un limite di lunghezza: se serve, riduco ancora.
    if (dati.length > 40000 && lato > 48) return immagineALogo(file, Math.round(lato * 0.66));
    return dati;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Riquadro del contenuto: esclude i bordi uniformi (bianchi, neri o trasparenti) attorno al logo.
function ritaglioBordi(img: HTMLImageElement) {
  const W = img.naturalWidth, H = img.naturalHeight;
  const k = Math.min(1, 400 / Math.max(W, H)); // analisi su una copia ridotta
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const px = (i: number) => [d[i], d[i + 1], d[i + 2], d[i + 3]];
  const sfondo = px(0);
  const uguale = (i: number) => {
    const p = px(i);
    if (sfondo[3] < 20) return p[3] < 20;
    return Math.abs(p[0] - sfondo[0]) + Math.abs(p[1] - sfondo[1]) + Math.abs(p[2] - sfondo[2]) < 40 && p[3] > 200;
  };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    if (!uguale((yy * w + xx) * 4)) { if (xx < x0) x0 = xx; if (yy < y0) y0 = yy; if (xx > x1) x1 = xx; if (yy > y1) y1 = yy; }
  }
  if (x1 < 0) return { x: 0, y: 0, w: W, h: H };
  const m = 2; // un filo di margine
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  return { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
}
