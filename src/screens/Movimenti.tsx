import { useMemo, useState } from 'react';
import { store, useStato, useStatoDi } from '../data/store';
import { daIso, euro, euroSegno, nelPeriodo, oggi, periodoDi, spostaPeriodo, MESI } from '../data/calc';
import { Icona, TestataChiara, toast, vai } from '../ui/comuni';

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

export function Movimenti({ soloComuni }: { soloComuni: boolean }) {
  const s = useStato();
  const g = s.impostazioni.giornoInizioPeriodo;
  const [delta, setDelta] = useState(0);
  const [testo, setTesto] = useState('');
  const [comuni, setComuni] = useState(soloComuni);
  const p = spostaPeriodo(periodoDi(oggi(), g), delta, g);
  const nomeCat = new Map(s.categorie.map((c) => [c.id, c.nome]));
  const conNota = new Set(s.note.filter((n) => !n.eliminato && n.collegamento === 'movimento').map((n) => n.collegatoA));
  const famConti = useStatoDi('famiglia').conti;
  const nomeConto = new Map([...s.conti.map((c) => [c.id, c.nome] as const), ...famConti.map((c) => ['f:' + c.id, `${c.nome} (Famiglia)`] as const)]);
  const lato = (id: string | undefined, m: { contoFamigliaId?: string }) => nomeConto.get(id || (m.contoFamigliaId ? 'f:' + m.contoFamigliaId : '')) ?? '';

  const lista = useMemo(() => {
    const t = testo.trim().toLowerCase();
    const base = comuni
      ? s.movimenti.filter((m) => !m.eliminato && m.comune && m.statoComune !== 'rimborsata' && m.statoComune !== 'contributo')
      : nelPeriodo(s.movimenti, p);
    return base
      .filter((m) => !t || [m.descrizione, nomeCat.get(m.categoriaId ?? ''), nomeConto.get(m.contoId), m.note].some((x) => x?.toLowerCase().includes(t)))
      .sort((a, b) => (b.data + b.creatoIl).localeCompare(a.data + a.creatoIl));
  }, [s.movimenti, p.inizio, testo, comuni]);

  const gruppi = new Map<string, typeof lista>();
  lista.forEach((m) => gruppi.set(m.data, [...(gruppi.get(m.data) ?? []), m]));

  async function segnaRimborsate() {
    if (!confirm(`Segnare ${lista.length} spese comuni come rimborsate?`)) return;
    for (const m of lista) await store.salvaMovimento({ ...m, statoComune: 'rimborsata' });
    toast('Spese comuni segnate come rimborsate');
  }

  return (
    <>
      <TestataChiara titolo="Movimenti">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px', height: 44, background: 'var(--surface)' }}>
            <Icona nome="cerca" size={18} />
            <input type="search" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca descrizione, categoria, conto" aria-label="Cerca" style={{ border: 0, outline: 0, flex: 1, fontSize: 15, background: 'transparent' }} />
          </label>
          <button type="button" className="chip" aria-pressed={comuni} onClick={() => setComuni(!comuni)}>Comuni</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {!comuni ? (
          <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => setDelta(delta - 1)}><Icona nome="sx" size={18} /></button>
            <div style={{ textAlign: 'center' }}><b>{p.etichetta}</b><div className="small muted">{p.intervallo}</div></div>
            <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => setDelta(delta + 1)}><Icona nome="dx" size={18} /></button>
          </div>
        ) : (
          <div className="avviso-famiglia">
            <div>Spese comuni anticipate e non ancora rimborsate: {euro(lista.reduce((t, m) => t + m.importo * (m.quotaComune ?? 1), 0))}.</div>
            {lista.length > 0 && <button type="button" className="btn" style={{ background: '#fff', color: 'var(--famiglia)' }} onClick={segnaRimborsate}>Segna tutte come rimborsate</button>}
          </div>
        )}

        {lista.length === 0 && <div className="scheda vuoto">Nessun movimento{testo ? ' trovato' : ' in questo periodo'}.</div>}
        {[...gruppi.entries()].map(([data, ms]) => {
          const d = daIso(data);
          return (
            <section className="sezione" key={data} style={{ gap: 6 }}>
              <div className="small muted" style={{ fontWeight: 600 }}>{GIORNI[d.getDay()]} {d.getDate()} {MESI[d.getMonth()]}</div>
              <div className="scheda">
                {ms.map((m) => {
                  const v = m.tipo === 'entrata' ? m.importo : m.tipo === 'spesa' ? -m.importo : 0;
                  return (
                    <button type="button" key={m.id} className="riga" onClick={() => vai(m.causale === 'conguaglio_famiglia' || m.causale === 'conguaglio' || m.causale === 'dalla_famiglia' ? 'altro/regola' : m.posizioneId && (m.causale === 'investimento' || m.causale === 'disinvestimento') ? `altro/posizione?id=${m.posizioneId}` : `nuovo?id=${m.id}`)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                      <div className="corpo">
                        <div className="titolo">{m.descrizione || nomeCat.get(m.categoriaId ?? '') || 'Giroconto'}{conNota.has(m.id) && <span className="muted" style={{ marginLeft: 6, verticalAlign: -3 }} aria-label="con nota"><Icona nome="nota" size={15} /></span>}</div>
                        <div className="sotto">
                          {m.causale === 'dalla_famiglia' ? `Dalla Famiglia · ${nomeConto.get(m.contoDestId ?? '') ?? ''}` : m.causale === 'conguaglio_famiglia' ? `Conguaglio Famiglia · ${nomeConto.get(m.contoId || m.contoDestId || '') ?? ''}` : m.causale === 'conguaglio' ? 'Conguaglio tra i componenti' : m.causale === 'investimento' ? `Investimento · ${nomeConto.get(m.contoId) ?? ''}` : m.causale === 'disinvestimento' ? `Disinvestimento · ${nomeConto.get(m.contoDestId ?? '') ?? ''}` : m.tipo === 'giroconto' ? `${lato(m.contoId, m)} → ${lato(m.contoDestId, m)}` : `${nomeCat.get(m.categoriaId ?? '') ?? (m.comune ? 'Spesa comune (Famiglia)' : '')} · ${nomeConto.get(m.contoId) ?? ''}`}
                          {m.comune ? ` · comune${(m.quotaComune ?? 1) < 1 ? ` ${Math.round((m.quotaComune ?? 1) * 100)}%` : ''}` : ''}
                        </div>
                      </div>
                      <div className={`importo num ${v > 0 ? 'ok-text' : ''}`}>{m.tipo === 'giroconto' ? euro(m.importo) : euroSegno(v)}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>
    </>
  );
}
