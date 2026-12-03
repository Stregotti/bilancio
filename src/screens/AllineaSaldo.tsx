import { useState } from 'react';
import { store, useStato } from '../data/store';
import type { Conto } from '../data/types';
import { euro, euroVisibile, oggi, saldoConto } from '../data/calc';
import { toast } from '../ui/comuni';

// Allinea il saldo dell'app a quello reale: la differenza diventa un movimento nella categoria "Ammanchi"
// (spesa se mancano soldi, rettifica se ce ne sono di più), come nell'Excel.
export function AllineaSaldo({ conto, chiudi }: { conto: Conto; chiudi: () => void }) {
  const s = useStato();
  const attuale = saldoConto(conto, s.movimenti);
  const [reale, setReale] = useState('');
  const cat = s.categorie.find((c) => c.tipo === 'spesa' && c.attiva && /ammanc/i.test(c.nome)) ?? s.categorie.find((c) => c.tipo === 'spesa' && c.attiva && /altr/i.test(c.nome));
  const v = Math.round((Number(reale.replace(/\./g, '').replace(',', '.').replace('−', '-')) || 0) * 100) / 100;
  const diff = Math.round((v - attuale) * 100) / 100;

  async function allinea() {
    if (reale.trim() === '' || Math.abs(diff) < 0.005) return toast('Nessuna differenza da registrare');
    if (!cat) return toast('Manca una categoria "Ammanchi"');
    // Saldo più basso del previsto = spesa non registrata; più alto = rettifica (spesa negativa).
    await store.salvaMovimento({
      data: oggi(), tipo: 'spesa', importo: -diff, contoId: conto.id, categoriaId: cat.id,
      descrizione: `Allineamento saldo ${conto.nome}`, note: `Saldo app ${euroVisibile(attuale, true)}, saldo reale ${euroVisibile(v, true)}`,
    });
    toast('Saldo allineato');
    chiudi();
  }

  return (
    <div style={{ padding: '4px 14px 14px 58px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--line-soft)' }}>
      <label className="campo">Saldo reale di oggi (€)
        <input inputMode="decimal" value={reale} onChange={(e) => setReale(e.target.value)} placeholder={String(attuale).replace('.', ',')} autoFocus />
      </label>
      {reale.trim() !== '' && (
        <div className="small" style={{ fontSize: 13 }}>
          {Math.abs(diff) < 0.005 ? 'Coincide con il saldo dell\'app.' : <>Differenza <b className={`num ${diff < 0 ? 'bad-text' : 'ok-text'}`}>{diff > 0 ? '+' : ''}{euro(diff, true)}</b>: verrà registrata in "{cat?.nome ?? 'Ammanchi'}"{diff > 0 ? ' come rettifica' : ''}.</>}
        </div>
      )}
      <div className="due">
        <button type="button" className="btn bordo" onClick={chiudi}>Annulla</button>
        <button type="button" className="btn pieno" onClick={allinea}>Allinea</button>
      </div>
    </div>
  );
}
