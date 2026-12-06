// Altro → Istruzioni: come funziona l'app, per ambito d'uso. Le icone (i) aprono «?c=capitolo&s=scheda».
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStatoDi } from '../data/store';
import { ISTRUZIONI, type ContestoIstruzioni } from '../data/istruzioni';
import { Icona, useRotta, vai } from '../ui/comuni';

/** «**testo**» → grassetto. */
function conGrassetto(t: string): ReactNode {
  return t.split('**').map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>));
}
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*\*/g, '');

export function Istruzioni() {
  const { parametri } = useRotta();
  const pers = useStatoDi('personale');
  const fam = useStatoDi('famiglia');
  const capRichiesto = parametri.get('c') ?? '';
  const schedaRichiesta = parametri.get('s') ?? '';
  const [cerca, setCerca] = useState('');
  const [aperte, setAperte] = useState<Set<string>>(() => new Set(schedaRichiesta ? [`${capRichiesto}/${schedaRichiesta}`] : []));
  const [capAperto, setCapAperto] = useState<string | null>(capRichiesto || null);

  // Funzioni attive su questo telefono: le istruzioni delle altre non compaiono nell'indice.
  const ctx: ContestoIstruzioni = useMemo(() => {
    const pos = [...pers.patrimonio, ...fam.patrimonio].filter((p) => !p.eliminato && !p.chiusa);
    const ha = (cl: string) => pos.some((p) => p.classe === cl);
    return {
      proposte: pers.proposte.length > 0,
      investimenti: ha('investimenti'), startup: ha('startup'), previdenza: ha('previdenza'), immobiliare: ha('immobiliare'), debiti: ha('debito'),
      famiglia: (fam.impostazioni.membri?.length ?? 0) > 0,
      famigliaCondivisa: !!fam.drive.condiviso,
    };
  }, [pers.proposte.length, pers.patrimonio, fam.patrimonio, fam.impostazioni.membri, fam.drive.condiviso]);

  useEffect(() => {
    const id = schedaRichiesta ? `istr-${capRichiesto}-${schedaRichiesta}` : capRichiesto ? `istr-${capRichiesto}` : '';
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 50);
  }, [capRichiesto, schedaRichiesta]);

  const q = norm(cerca.trim());
  // Chi arriva da una (i) vede sempre quella scheda, anche se nell'indice sarebbe nascosta.
  const capitoli = ISTRUZIONI.map((c) => ({
    ...c,
    schede: c.schede.filter((s) => {
      const richiesta = c.id === capRichiesto && s.id === schedaRichiesta;
      const visibile = richiesta || ((!c.visibile || c.visibile(ctx) || c.id === capRichiesto) && (!s.visibile || s.visibile(ctx)));
      return visibile && (!q || norm(`${c.titolo} ${s.titolo} ${s.righe.join(' ')}`).includes(q));
    }),
  })).filter((c) => c.schede.length > 0);

  const alterna = (k: string) => { const n = new Set(aperte); n.has(k) ? n.delete(k) : n.add(k); setAperte(n); };

  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : vai('altro'))}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>Istruzioni</h1>
      </header>
      <main className="pagina">
        <label className="campo"><span className="sr">Cerca nelle istruzioni</span>
          <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca (es. spesa comune, carta, budget)" />
        </label>
        {capitoli.length === 0 && <div className="vuoto">Nessuna istruzione trovata.</div>}
        {capitoli.map((c) => {
          const capAp = !!q || capAperto === c.id;
          return (
            <section key={c.id} id={`istr-${c.id}`} className="scheda" style={{ scrollMarginTop: 12 }}>
              <button type="button" className="riga" aria-expanded={capAp} onClick={() => setCapAperto(capAp && !q ? null : c.id)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }}>
                <span className="muted" style={{ display: 'flex', transform: capAp ? 'rotate(90deg)' : undefined }}><Icona nome="dx" size={16} /></span>
                <div className="corpo"><div className="titolo" style={{ fontSize: 16 }}>{c.titolo}</div><div className="sotto">{c.schede.map((s) => s.titolo).join(' · ')}</div></div>
              </button>
              {capAp && c.schede.map((s) => {
                const k = `${c.id}/${s.id}`;
                const ap = !!q || aperte.has(k);
                return (
                  <div key={k} id={`istr-${c.id}-${s.id}`} style={{ borderTop: '1px solid var(--line-soft)', scrollMarginTop: 12 }}>
                    <button type="button" aria-expanded={ap} onClick={() => alterna(k)} style={{ width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px 8px 38px', background: 'none', border: 0, textAlign: 'left', font: 'inherit', fontWeight: 600, fontSize: 14 }}>
                      <span style={{ flex: 1 }}>{s.titolo}</span><span className="muted" style={{ display: 'flex', transform: ap ? 'rotate(90deg)' : undefined }}><Icona nome="dx" size={14} /></span>
                    </button>
                    {ap && <ul style={{ margin: 0, padding: '0 16px 12px 56px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, lineHeight: 1.45 }}>{s.righe.map((r, i) => <li key={i}>{conGrassetto(r)}</li>)}</ul>}
                  </div>
                );
              })}
            </section>
          );
        })}
      </main>
    </>
  );
}
