import { store, useStato } from '../data/store';
import { ciSonoDatiEsempio, collega, inSospeso, scollega, sincronizza, useSync } from '../data/sync';
import { toast } from '../ui/comuni';

// Riga di stato della sincronizzazione (Home e pagina Google Drive).
export function StatoSync({ compatta = false }: { compatta?: boolean }) {
  const sync = useSync();
  const s = useStato();
  if (sync.fase === 'non-configurato' || (sync.fase === 'scollegato' && compatta)) return null;
  const sospesi = inSospeso();
  const testo = sync.fase === 'scollegato' ? 'Dati solo su questo telefono'
    : sync.fase === 'ok' && sospesi > 0 ? `${sospesi} ${sospesi === 1 ? 'modifica' : 'modifiche'} da sincronizzare`
    : sync.messaggio ?? '';
  const colore = sync.fase === 'errore' ? 'var(--bad-text)' : sync.fase === 'serve-accesso' ? 'var(--warn-text)' : 'var(--muted)';
  return (
    <div className="scheda" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 8px 8px 14px' }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: sync.fase === 'ok' && sospesi === 0 ? 'var(--ok)' : sync.fase === 'errore' ? 'var(--bad-fill)' : 'var(--warn-fill)' }} />
      <span className="small" style={{ flex: 1, color: colore, fontSize: 13 }} role="status">{testo}</span>
      {sync.fase === 'serve-accesso' && <button type="button" className="btn pieno" onClick={() => collega(false)}>Riconnetti</button>}
      {(sync.fase === 'errore' || (sync.fase === 'ok' && sospesi > 0)) && s.drive.collegato && <button type="button" className="btn" onClick={() => sincronizza().catch(() => {})}>Riprova</button>}
    </div>
  );
}

export function PaginaDrive() {
  const s = useStato();
  const sync = useSync();

  async function avvia() {
    if (ciSonoDatiEsempio()) {
      if (!confirm('Sul telefono ci sono i dati di esempio: li cancello prima di collegare Google Drive, così non finiscono nel tuo foglio. Procedo?')) return;
      await store.sostituisciTutto({ movimenti: [], conti: [], categorie: s.categorie, budget: [], impostazioni: s.impostazioni });
    }
    await collega(true);
  }

  if (sync.fase === 'non-configurato') {
    return <div className="scheda pad" style={{ fontSize: 14 }}>Il collegamento con Google Drive sarà attivo appena inseriamo il codice del progetto Google (Client ID).</div>;
  }

  return (
    <>
      <div className="scheda pad" style={{ fontSize: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <b>Come funziona</b>
        <span className="muted">I dati vengono salvati nel foglio Google "Bilancio — Personale", nella cartella "Bilancio" del tuo Drive. Il telefono ne tiene una copia, quindi l'app funziona anche offline; le modifiche si sincronizzano da sole.</span>
        <span className="muted">L'app vede solo i file che crea lei: il resto del tuo Drive resta privato.</span>
      </div>
      <StatoSync />
      {!s.drive.collegato ? (
        <button type="button" className="btn pieno largo" onClick={avvia}>Collega Google Drive</button>
      ) : (
        <>
          <button type="button" className="btn pieno largo" disabled={sync.fase === 'in-corso'} onClick={() => sincronizza().then(() => toast('Sincronizzato')).catch(() => {})}>Sincronizza ora</button>
          {s.drive.link && <a className="btn bordo largo" href={s.drive.link} target="_blank" rel="noopener" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>Apri il foglio su Google</a>}
          <button type="button" className="btn pericolo largo" onClick={async () => { if (confirm('Scollegare Google Drive? I dati restano sia sul telefono sia nel foglio.')) { await scollega(); toast('Google Drive scollegato'); } }}>Scollega</button>
          {s.drive.ultimaSync && <p className="small muted" style={{ textAlign: 'center' }}>Ultima sincronizzazione: {new Date(s.drive.ultimaSync).toLocaleString('it-IT')}</p>}
        </>
      )}
    </>
  );
}
