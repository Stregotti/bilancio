import { Info } from '../ui/comuni';
import { useState } from 'react';
import { useStato } from '../data/store';
import { dataBreve, euro } from '../data/calc';
import { addebitiDovuti, confermaAddebito, confermaRicorrente, dovute, saltaRicorrente } from '../data/scadenze';
import { toast, vai } from '../ui/comuni';

// In Home: ricorrenti da confermare e addebiti delle carte da registrare.
export function ScadenzeHome() {
  const s = useStato();
  const [modifica, setModifica] = useState<string | null>(null);
  const [importo, setImporto] = useState('');
  const ricorrenti = dovute(s).filter((x) => !x.r.automatica);
  const addebiti = addebitiDovuti(s);
  if (ricorrenti.length === 0 && addebiti.length === 0) return null;
  const nomeConto = new Map(s.conti.map((c) => [c.id, c.nome]));
  const num = (t: string) => Math.round((Number(t.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;

  return (
    <section className="sezione">
      <h2 style={{ display: 'flex', alignItems: 'center' }}>Da registrare<Info a="home/dafare" piccola /></h2>
      <div className="scheda">
        {addebiti.map((a) => (
          <div className="riga" key={a.id} style={{ flexWrap: 'wrap' }}>
            <div className="corpo">
              <div className="titolo">Addebito {a.carta.nome}</div>
              <div className="sotto">{euro(a.importo, true)} su {nomeConto.get(a.carta.contoAddebitoId!)} · {dataBreve(a.data)} · estratto chiuso il {dataBreve(a.chiusura)}</div>
            </div>
            {modifica === a.id ? (
              <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                <input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} aria-label="Importo addebitato" autoFocus style={{ flex: 1, height: 44, border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px' }} />
                <button type="button" className="btn pieno" onClick={async () => { await confermaAddebito(a, num(importo)); setModifica(null); toast('Addebito registrato'); }}>Registra</button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn bordo" onClick={() => { setModifica(a.id); setImporto(String(a.importo).replace('.', ',')); }}>Altro importo</button>
                <button type="button" className="btn pieno" onClick={async () => { await confermaAddebito(a); toast('Addebito registrato'); }}>Conferma</button>
              </div>
            )}
          </div>
        ))}
        {ricorrenti.map(({ r, data }) => (
          <div className="riga" key={r.id + data}>
            <div className="corpo">
              <div className="titolo">{r.descrizione}</div>
              <div className="sotto">{euro(r.importo, true)} · {nomeConto.get(r.contoId)} · {dataBreve(data)}</div>
            </div>
            <button type="button" className="btn bordo" onClick={async () => { await saltaRicorrente(r, data); toast('Saltata'); }}>Salta</button>
            <button type="button" className="btn pieno" onClick={async () => { await confermaRicorrente(r, data); toast('Registrata'); }}>Conferma</button>
          </div>
        ))}
      </div>
      <span className="small muted">Se l'importo è diverso, conferma e poi correggilo in Movimenti. <button type="button" className="link" onClick={() => vai('altro/ricorrenti')}>Gestisci ricorrenti</button></span>
    </section>
  );
}
