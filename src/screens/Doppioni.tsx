// Possibili doppioni nella contabilità di Famiglia (es. la stessa bolletta registrata da entrambi i componenti).
import { storeFamiglia, storePersonale, useStatoDi } from '../data/store';
import { dataBreve, euro } from '../data/calc';
import { autoreDi, chiaveCoppia, originaleMio, possibiliDoppioni } from '../data/famiglia';
import type { Movimento } from '../data/types';
import { TestataChiara, toast } from '../ui/comuni';

export function Doppioni() {
  const fam = useStatoDi('famiglia');
  useStatoDi('personale');
  const coppie = possibiliDoppioni(fam.movimenti, fam.impostazioni.nonDoppioni);

  async function nonDoppioni(a: Movimento, b: Movimento) {
    await storeFamiglia.salvaImpostazioni({ nonDoppioni: [...(fam.impostazioni.nonDoppioni ?? []), chiaveCoppia(a.id, b.id)] });
    toast('Segnate come spese diverse');
  }

  async function elimina(m: Movimento) {
    const mio = originaleMio(m);
    if (mio) {
      if (!confirm('È una tua spesa comune anticipata: la elimino anche dalla tua contabilità personale?')) return;
      await storePersonale.salvaMovimento({ ...mio, eliminato: true });
    } else {
      if (!confirm(`Eliminare «${m.descrizione || 'spesa'}» di ${euro(m.importo)} dalla Famiglia?`)) return;
      await storeFamiglia.salvaMovimento({ ...m, eliminato: true });
    }
    toast('Doppione eliminato');
  }

  const lato = (m: Movimento) => {
    const cat = fam.categorie.find((c) => c.id === m.categoriaId)?.nome;
    const conto = fam.conti.find((c) => c.id === m.contoId)?.nome;
    const chi = autoreDi(m);
    const altrui = m.id.startsWith('pers-') && !originaleMio(m);
    return (
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <b style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.descrizione || cat || 'Spesa'}</b>
        <span className="small muted">{dataBreve(m.data)}{cat ? ` · ${cat}` : ''}</span>
        <span className="small muted">{conto ?? ''}{chi ? ` · da ${chi}` : ''}</span>
        {altrui
          ? <span className="small muted">Spesa anticipata da {chi ?? "l'altro componente"}: si elimina dal suo telefono.</span>
          : <button type="button" className="btn bordo" style={{ minHeight: 44 }} onClick={() => elimina(m)}>Elimina questa</button>}
      </div>
    );
  };

  return (
    <>
      <TestataChiara titolo="Possibili doppioni" />
      <main className="pagina">
        <p className="small muted" style={{ margin: 0 }}>Spese della Famiglia con lo stesso importo a pochi giorni di distanza: forse registrate due volte, per esempio da entrambi.</p>
        {coppie.length === 0 ? <div className="vuoto">Nessun possibile doppione.</div> : coppie.map(([a, b]) => (
          <section key={chiaveCoppia(a.id, b.id)} className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b className="num" style={{ fontSize: 18 }}>{euro(a.importo)}</b></div>
            <div style={{ display: 'flex', gap: 12 }}>{lato(a)}{lato(b)}</div>
            <button type="button" className="link" style={{ alignSelf: 'flex-start', minHeight: 44 }} onClick={() => nonDoppioni(a, b)}>Non sono doppioni</button>
          </section>
        ))}
      </main>
    </>
  );
}
