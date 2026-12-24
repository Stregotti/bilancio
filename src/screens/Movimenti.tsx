import { Fragment, useMemo, useState } from 'react';
import { store, useStato, useStatoDi } from '../data/store';
import { contributiPersonali, contributiRicevuti, daFamiglia, daIso, euro, euroSegno, nelPeriodo, oggi, periodoDi, saldoConto, spostaPeriodo, MESI } from '../data/calc';
import { AllineaSaldo } from './AllineaSaldo';
import type { Movimento } from '../data/types';
import { Icona, TestataChiara, toast, vai } from '../ui/comuni';

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/** Il testo cercato, se è un importo (es. «45», «45,5», «1.200»), normalizzato come «45», «45,5», «1200». */
function importoCercato(t: string): string | null {
  let x = t.replace(/[€\s]/g, '').replace(/^[-+−]/, '');
  if (!/^\d[\d.,]*$/.test(x)) return null;
  if (x.includes(',')) x = x.replace(/\./g, '');
  else if (/\.\d{3}(\.|$)/.test(x)) x = x.replace(/\./g, '');
  else x = x.replace('.', ',');
  return x;
}
const importoTesto = (m: Movimento) => Math.abs(m.importo).toFixed(2).replace('.', ',');

// Filtri aperti dai riquadri della Home: entrate, contributi alla Famiglia (Personale), spese pagate da voi (Famiglia).
export type FiltroMovimenti = 'entrate' | 'famiglia' | 'anticipate';

export function Movimenti({ soloComuni, contoId, filtro, giorno, delta: deltaIniziale }: { soloComuni: boolean; contoId?: string; filtro?: FiltroMovimenti; giorno?: number; delta?: number }) {
  const s = useStato();
  const g = giorno ?? s.impostazioni.giornoInizioPeriodo;
  const [delta, setDelta] = useState(deltaIniziale ?? 0);
  const anticipi = new Set(s.conti.filter((c) => c.membro).map((c) => c.id));
  const nelFiltro = (m: Movimento) => !filtro ? true
    : filtro === 'entrate' ? m.tipo === 'entrata'
    : filtro === 'famiglia' ? (m.tipo === 'spesa' && !!m.comune && m.statoComune !== 'rimborsata') || (m.tipo === 'giroconto' && (m.causale === 'contributo_famiglia' || m.causale === 'conguaglio_famiglia' || daFamiglia(m)))
    : (m.tipo === 'spesa' && anticipi.has(m.contoId)) || (m.tipo === 'giroconto' && m.causale === 'rimborso_componente');
  const TITOLI: Record<FiltroMovimenti, string> = { entrate: 'Solo le entrate', famiglia: 'Solo i contributi alla Famiglia', anticipate: 'Solo le spese pagate da voi' };
  const [testo, setTesto] = useState('');
  const [comuni, setComuni] = useState(soloComuni);
  const [allinea, setAllinea] = useState(false);
  const conto = contoId ? s.conti.find((c) => c.id === contoId) : undefined;
  const delConto = (m: Movimento) => !conto || m.contoId === conto.id || m.contoDestId === conto.id;
  const p = spostaPeriodo(periodoDi(oggi(), g), delta, g);
  const nomeCat = new Map(s.categorie.map((c) => [c.id, c.nome]));
  const conNota = new Set(s.note.filter((n) => !n.eliminato && n.collegamento === 'movimento').map((n) => n.collegatoA));
  const famConti = useStatoDi('famiglia').conti;
  const nomeConto = new Map([...s.conti.map((c) => [c.id, c.nome] as const), ...famConti.map((c) => ['f:' + c.id, `${c.nome} (Famiglia)`] as const)]);
  const lato = (id: string | undefined, m: { contoFamigliaId?: string }) => nomeConto.get(id || (m.contoFamigliaId ? 'f:' + m.contoFamigliaId : '')) ?? '';

  const lista = useMemo(() => {
    const t = testo.trim().toLowerCase();
    const imp = importoCercato(t);
    // Con una ricerca guardo in tutti i periodi; senza, solo nel periodo scelto.
    const base = comuni
      ? s.movimenti.filter((m) => !m.eliminato && m.comune && m.statoComune !== 'rimborsata' && m.statoComune !== 'contributo')
      : t ? s.movimenti.filter((m) => !m.eliminato) : nelPeriodo(s.movimenti, p);
    return base
      .filter(delConto)
      .filter(nelFiltro)
      .filter((m) => !t || [m.descrizione, nomeCat.get(m.categoriaId ?? ''), nomeConto.get(m.contoId), nomeConto.get(m.contoDestId ?? ''), m.note].some((x) => x?.toLowerCase().includes(t))
        || (!!imp && (importoTesto(m) === imp || importoTesto(m).startsWith(imp.includes(',') ? imp : imp + ','))))
      .sort((a, b) => (b.data + b.creatoIl).localeCompare(a.data + a.creatoIl));
  }, [s.movimenti, p.inizio, testo, comuni, contoId, filtro]);

  // Subtotali della vista (conto o filtro): periodo scelto e da inizio anno (dal primo periodo di gennaio).
  const inizioAnno = spostaPeriodo(p, -p.mese, g).inizio;
  const subtotali = useMemo(() => {
    if (!conto && !filtro) return null;
    const vista = (da: string, a: string) => s.movimenti.filter((m) => !m.eliminato && m.data >= da && m.data < a && delConto(m) && nelFiltro(m));
    const calcola = (ms: Movimento[]) => {
      if (conto) {
        let entrate = 0, uscite = 0;
        for (const m of ms) {
          const v = m.tipo === 'entrata' ? m.importo : m.tipo === 'spesa' ? -m.importo : m.contoDestId === conto.id ? m.importo : -m.importo;
          if (v >= 0) entrate += v; else uscite -= v;
        }
        return { righe: [['Entrate', entrate], ['Uscite', -uscite]] as [string, number][], totale: entrate - uscite };
      }
      if (filtro === 'famiglia') { const c = contributiPersonali(ms); return { righe: [['ordinari', c.ordinari], ['straordinari', c.straordinari]] as [string, number][], totale: c.ordinari + c.straordinari }; }
      if (filtro === 'anticipate') return { righe: [], totale: contributiRicevuti(ms, s.conti).straordinari };
      return { righe: [], totale: ms.reduce((t, m) => t + m.importo, 0) };
    };
    return { periodo: calcola(vista(p.inizio, p.fine)), anno: calcola(vista(inizioAnno, p.fine)) };
  }, [s.movimenti, p.inizio, contoId, filtro]);
  const Subtotali = () => subtotali && (
    <div className="small" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', columnGap: 14, rowGap: 3, alignItems: 'baseline', borderTop: '1px solid var(--line-soft)', paddingTop: 8 }}>
      <span /><span className="muted" style={{ textAlign: 'right' }}>{MESI[p.mese]}</span><span className="muted" style={{ textAlign: 'right' }}>da inizio anno</span>
      {subtotali.periodo.righe.map(([t, v], i) => (
        <Fragment key={t}><span className="muted">{t}</span><span className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{euro(v, true)}</span><span className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{euro(subtotali.anno.righe[i][1], true)}</span></Fragment>
      ))}
      <b>{conto ? 'Netto' : 'Totale'}</b>
      <b className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{euro(subtotali.periodo.totale, true)}</b>
      <b className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{euro(subtotali.anno.totale, true)}</b>
    </div>
  );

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
            <input type="search" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca descrizione, categoria, conto, importo" aria-label="Cerca" style={{ border: 0, outline: 0, flex: 1, fontSize: 15, background: 'transparent' }} />
          </label>
          <button type="button" className="chip" aria-pressed={comuni} onClick={() => setComuni(!comuni)}>Comuni</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {conto && (
          <div className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderLeft: '4px solid var(--accent)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1 }}><div className="small muted">Solo i movimenti di</div><b style={{ fontSize: 17 }}>{conto.nome}</b></div>
              <div style={{ textAlign: 'right' }}><div className="small muted">Saldo oggi</div><b className={`num ${saldoConto(conto, s.movimenti) < 0 ? 'bad-text' : ''}`}>{euro(saldoConto(conto, s.movimenti), true)}</b></div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn bordo" style={{ flex: 1 }} onClick={() => setAllinea(!allinea)} aria-expanded={allinea}>Allinea saldo</button>
              <button type="button" className="btn bordo" style={{ flex: 1 }} onClick={() => vai('movimenti')}>Tutti i movimenti</button>
            </div>
            <Subtotali />
            {allinea && <AllineaSaldo conto={conto} chiudi={() => setAllinea(false)} />}
          </div>
        )}
        {filtro && (() => {
          return (
            <div className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderLeft: '4px solid var(--accent)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1 }}><div className="small muted">{p.etichetta}{testo.trim() ? ' · ricerca in tutti i periodi' : ''}</div><b style={{ fontSize: 16 }}>{TITOLI[filtro]}</b></div>
              </div>
              <Subtotali />
              {filtro === 'entrate' && (s.impostazioni.membri ?? []).length > 0 && (() => {
                // Famiglia: entrate per componente (contributi dai vostri conti) e altre entrate.
                const per = new Map<string, number>();
                for (const m of lista) { const k = m.categoriaId?.startsWith('fe-contributo-') ? m.categoriaId.slice(14) : ''; per.set(k, (per.get(k) ?? 0) + m.importo); }
                return <div className="small muted num">{(s.impostazioni.membri ?? []).map((x) => `${x.nome} ${euro(per.get(x.id) ?? 0, true)}`).join(' · ')}{per.get('') ? ` · altre entrate ${euro(per.get('')!, true)}` : ''}</div>;
              })()}
              <button type="button" className="btn bordo" onClick={() => vai('movimenti')}>Tutti i movimenti</button>
            </div>
          );
        })()}
        {testo.trim() && !comuni && <div className="small muted" style={{ padding: '0 4px', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>Ricerca in tutti i periodi: {lista.length} {lista.length === 1 ? 'movimento' : 'movimenti'}</span>
          {lista.length > 0 && <span className="num" style={{ whiteSpace: 'nowrap' }}>
            {(() => { const e = lista.filter((m) => m.tipo === 'entrata').reduce((t, m) => t + m.importo, 0), u = lista.filter((m) => m.tipo === 'spesa').reduce((t, m) => t + m.importo, 0); return `${e ? `+${euro(e, true)} ` : ''}${u ? `−${euro(u, true)}` : ''}`; })()}
          </span>}
        </div>}
        {!comuni && !testo.trim() ? (
          <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => setDelta(delta - 1)}><Icona nome="sx" size={18} /></button>
            <div style={{ textAlign: 'center' }}><b>{p.etichetta}</b><div className="small muted">{p.intervallo}</div></div>
            <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => setDelta(delta + 1)}><Icona nome="dx" size={18} /></button>
          </div>
        ) : comuni ? (
          <div className="avviso-famiglia">
            <div>Spese comuni anticipate e non ancora rimborsate: {euro(lista.reduce((t, m) => t + m.importo * (m.quotaComune ?? 1), 0))}.</div>
            {lista.length > 0 && <button type="button" className="btn" style={{ background: '#fff', color: 'var(--famiglia)' }} onClick={segnaRimborsate}>Segna tutte come rimborsate</button>}
          </div>
        ) : null}

        {lista.length === 0 && <div className="scheda vuoto">Nessun movimento{testo ? ' trovato' : ' in questo periodo'}.</div>}
        {[...gruppi.entries()].map(([data, ms]) => {
          const d = daIso(data);
          return (
            <section className="sezione" key={data} style={{ gap: 6 }}>
              <div className="small muted" style={{ fontWeight: 600 }}>{GIORNI[d.getDay()]} {d.getDate()} {MESI[d.getMonth()]}</div>
              <div className="scheda">
                {ms.map((m) => {
                  // Nella vista di un conto anche i giroconti hanno il segno: + se entrano, − se escono.
                  const v = m.tipo === 'entrata' ? m.importo : m.tipo === 'spesa' ? -m.importo : conto ? (m.contoDestId === conto.id ? m.importo : -m.importo) : 0;
                  return (
                    <button type="button" key={m.id} className="riga" onClick={() => vai(m.causale === 'conguaglio_famiglia' || m.causale === 'conguaglio' || m.causale === 'dalla_famiglia' ? 'altro/regola' : m.posizioneId && (m.causale === 'investimento' || m.causale === 'disinvestimento' || m.causale === 'estinzione') ? `altro/posizione?id=${m.posizioneId}` : `nuovo?id=${m.id}`)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                      <div className="corpo">
                        <div className="titolo">{m.descrizione || nomeCat.get(m.categoriaId ?? '') || 'Giroconto'}{conNota.has(m.id) && <span className="muted" style={{ marginLeft: 6, verticalAlign: -3 }} aria-label="con nota"><Icona nome="nota" size={15} /></span>}</div>
                        <div className="sotto">
                          {m.causale === 'dalla_famiglia' ? `Dalla Famiglia · ${nomeConto.get(m.contoDestId ?? '') ?? ''}` : m.causale === 'conguaglio_famiglia' ? `Conguaglio Famiglia · ${nomeConto.get(m.contoId || m.contoDestId || '') ?? ''}` : m.causale === 'conguaglio' ? 'Conguaglio tra i componenti' : m.causale === 'estinzione' ? `Estinzione parziale · ${nomeConto.get(m.contoId) ?? ''}` : m.causale === 'investimento' ? `Investimento · ${nomeConto.get(m.contoId) ?? ''}` : m.causale === 'disinvestimento' ? `Disinvestimento · ${nomeConto.get(m.contoDestId ?? '') ?? ''}` : m.tipo === 'giroconto' ? `${lato(m.contoId, m)} → ${lato(m.contoDestId, m)}` : `${nomeCat.get(m.categoriaId ?? '') ?? (m.comune ? 'Spesa comune (Famiglia)' : '')} · ${nomeConto.get(m.contoId) ?? ''}`}
                          {m.comune ? ` · comune${(m.quotaComune ?? 1) < 1 ? ` ${Math.round((m.quotaComune ?? 1) * 100)}%` : ''}` : ''}
                        </div>
                      </div>
                      <div className={`importo num ${v > 0 ? 'ok-text' : ''}`}>{m.tipo === 'giroconto' && !conto ? euro(m.importo) : euroSegno(v)}</div>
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
