// Consegna di un file generato: sul telefono apre il pannello "Condividi" (Salva in File, Mail, Drive…),
// sul computer lo scarica.
export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function consegnaFile(nome: string, dati: Uint8Array, mime = MIME_XLSX) {
  const blob = new Blob([dati], { type: mime });
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobile && 'canShare' in navigator) {
    const file = new File([blob], nome, { type: mime });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nome }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
