// Nota integrativa: elenco, scheda di modifica e note collegate a movimenti, conti, categorie e mesi.
import { useMemo, useState } from 'react';
import { store, useStato, type Stato } from '../data/store';
import type { CollegamentoNota, Nota } from '../data/types';
import { oggi } from '../data/calc';
import { etichettaCollegamento, noteAttive, noteDi } from '../data/note';
export { etichettaCollegamento, noteAttive, noteDi };
import { Icona, Info, toast, useRotta, vai } from '../ui/comuni';

const NOMI: Record<CollegamentoNota, string> = { nessuno: 'Nessuno', periodo: 'Mese', conto: 'Conto', categoria: 'Categoria', movimento: 'Movimento' };
const apriNota = (id: string) => vai(`altro/nota-scheda?id=${id}`);
const nuovaNota = (c?: CollegamentoNota, a?: string) => vai(`altro/nota-scheda${c ? `?c=${c}&a=${encodeURIComponent(a ?? '')}` : ''}`);

function RigaNota({ n, s, senzaCollegamento }: { n: Nota; s: Stato; senzaCollegamento?: boolean }) {
  const coll = senzaCollegamento ? null : etichettaCollegamento(n, s);
  const anteprima = n.testo.split('\n').find((r) => r.trim()) ?? '';
  return (
    <button type="button" className="riga" onClick={() => apriNota(n.id)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left', alignItems: 'flex-start' }}>
      <span style={{ color: n.fissata ? 'var(--accent)' : 'var(--muted)', paddingTop: 2 }}><Icona nome={n.fissata ? 'puntina' : 'nota'} size={18} /></span>
      <div className="corpo">
        <div className="titolo">{n.titolo || anteprima || 'Nota senza titolo'}</div>
        {n.titolo && anteprima && <div className="sotto">{anteprima}</div>}
        {coll && <div className="etichetta-nota">{coll}</div>}
      </div>
    </button>
  );
}

// ---------- Elenco (Altro → Nota integrativa) ----------
export function ElencoNote() {
  const s = useStato();
  const [testo, setTesto] = useState('');
  const [filtro, setFiltro] = useState<'tutte' | 'fissate' | 'collegate'>('tutte');
  const lista = useMemo(() => {
    const q = testo.trim().toLowerCase();
    return noteAttive(s)
      .filter((n) => filtro === 'tutte' || (filtro === 'fissate' ? n.fissata : n.collegamento !== 'nessuno'))
      .filter((n) => !q || `${n.titolo}\n${n.testo}\n${etichettaCollegamento(n, s) ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => Number(!!b.fissata) - Number(!!a.fissata) || b.modificatoIl.localeCompare(a.modificatoIl));
  }, [s.note, s.movimenti, testo, filtro]);
  const fissate = lista.filter((n) => n.fissata);
  const altre = lista.filter((n) => !n.fissata);

  return (
    <>
      <button type="button" className="btn pieno largo" onClick={() => nuovaNota()}><Icona nome="piu" size={18} /> Nuova nota</button>
      {noteAttive(s).length > 0 && (
        <>
          <label className="campo"><input type="search" placeholder="Cerca nelle note" value={testo} onChange={(e) => setTesto(e.target.value)} /></label>
          <div className="segmenti">
            {([['tutte', 'Tutte'], ['fissate', 'Istruzioni'], ['collegate', 'Collegate']] as const).map(([v, t]) => (
              <button type="button" key={v} aria-pressed={filtro === v} onClick={() => setFiltro(v)}>{t}</button>
            ))}
          </div>
        </>
      )}
      {lista.length === 0 && (
        <div className="scheda vuoto">
          {noteAttive(s).length === 0
            ? "Scrivi qui istruzioni, criteri e spiegazioni: come classifichi certe spese, perché un mese è anomalo, a cosa serve un conto. Puoi collegare una nota a un mese, un conto, una categoria o un movimento."
            : 'Nessuna nota trovata.'}
        </div>
      )}
      {fissate.length > 0 && (
        <section className="sezione" style={{ gap: 6 }}>
          <div className="small muted" style={{ fontWeight: 600 }}>Istruzioni e criteri</div>
          <div className="scheda">{fissate.map((n) => <RigaNota key={n.id} n={n} s={s} />)}</div>
        </section>
      )}
      {altre.length > 0 && (
        <section className="sezione" style={{ gap: 6 }}>
          {fissate.length > 0 && <div className="small muted" style={{ fontWeight: 600 }}>Note</div>}
          <div className="scheda">{altre.map((n) => <RigaNota key={n.id} n={n} s={s} />)}</div>
        </section>
      )}
    </>
  );
}

// ---------- Scheda di una nota ----------
export function SchedaNota() {
  const s = useStato();
  const { parametri } = useRotta();
  const id = parametri.get('id');
  const esistente = id ? s.note.find((n) => n.id === id) : undefined;
  const [titolo, setTitolo] = useState(esistente?.titolo ?? '');
  const [testo, setTesto] = useState(esistente?.testo ?? '');
  const [fissata, setFissata] = useState(!!esistente?.fissata);
  const [coll, setColl] = useState<CollegamentoNota>(esistente?.collegamento ?? (parametri.get('c') as CollegamentoNota) ?? 'nessuno');
  const [a, setA] = useState(esistente?.collegatoA ?? parametri.get('a') ?? '');
  const movimentoFisso = coll === 'movimento' && !!a;

  const indietro = () => (history.length > 1 ? history.back() : vai('altro/nota'));
  async function salva() {
    if (!titolo.trim() && !testo.trim()) return toast('Scrivi un titolo o un testo');
    if (coll !== 'nessuno' && !a) return toast(`Scegli ${coll === 'periodo' ? 'il mese' : coll === 'conto' ? 'il conto' : coll === 'categoria' ? 'la categoria' : 'il movimento'}`);
    await store.salvaNota({
      ...(esistente ?? {}), titolo: titolo.trim(), testo: testo.replace(/\s+$/, ''), fissata,
      collegamento: coll, collegatoA: coll === 'nessuno' ? undefined : a, eliminato: undefined,
    });
    toast('Nota salvata');
    indietro();
  }
  async function elimina() {
    if (!esistente || !confirm('Eliminare questa nota?')) return;
    await store.eliminaNota(esistente.id);
    toast('Nota eliminata');
    indietro();
  }
  if (id && !esistente) return <div className="pagina"><div className="scheda vuoto">Nota non trovata.</div></div>;

  const categorie = [...s.categorie].filter((c) => c.attiva !== false || c.id === a).sort((x, y) => (x.tipo + x.macro + String(x.ordine).padStart(6, '0')).localeCompare(y.tipo + y.macro + String(y.ordine).padStart(6, '0')));
  const macro = [...new Set(categorie.map((c) => `${c.tipo}|${c.macro}`))];

  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={indietro}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>{esistente ? 'Nota' : 'Nuova nota'}</h1>
        <Info a="altro/nota" />
        {esistente && <button type="button" className="icona-btn" aria-label="Elimina" onClick={elimina} style={{ color: 'var(--bad-text)' }}><Icona nome="cestino" /></button>}
      </header>
      <main className="pagina">
        <label className="campo">Titolo<input value={titolo} onChange={(e) => setTitolo(e.target.value)} placeholder="Es. Criterio per le spese auto" /></label>
        <label className="campo">Testo
          <textarea value={testo} onChange={(e) => setTesto(e.target.value)} rows={8} style={{ minHeight: 180 }} placeholder="Scrivi liberamente" />
        </label>
        <button type="button" className="interruttore" aria-pressed={fissata} onClick={() => setFissata(!fissata)}><span className="traccia" />Istruzione o criterio (in cima all'elenco)</button>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2>Collegata a</h2>
          {movimentoFisso ? (
            <div className="scheda pad" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, fontSize: 14 }}>{etichettaCollegamento({ collegamento: 'movimento', collegatoA: a } as Nota, s)}</span>
              <button type="button" className="btn" onClick={() => vai(`nuovo?id=${a}`)}>Apri</button>
              <button type="button" className="btn" onClick={() => { setColl('nessuno'); setA(''); }}>Scollega</button>
            </div>
          ) : (
            <>
              <div className="chips">
                {(['nessuno', 'periodo', 'conto', 'categoria'] as CollegamentoNota[]).map((c) => (
                  <button type="button" key={c} className="chip" aria-pressed={coll === c} onClick={() => { setColl(c); setA(c === 'periodo' ? oggi().slice(0, 7) : ''); }}>{NOMI[c]}</button>
                ))}
              </div>
              {coll === 'periodo' && <label className="campo">Mese<input type="month" value={a} onChange={(e) => setA(e.target.value)} /></label>}
              {coll === 'conto' && (
                <label className="campo">Conto
                  <select value={a} onChange={(e) => setA(e.target.value)}>
                    <option value="">Scegli…</option>
                    {s.conti.filter((c) => c.attivo || c.id === a).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </label>
              )}
              {coll === 'categoria' && (
                <label className="campo">Categoria
                  <select value={a} onChange={(e) => setA(e.target.value)}>
                    <option value="">Scegli…</option>
                    {macro.map((k) => {
                      const [tipo, m] = k.split('|');
                      return (
                        <optgroup key={k} label={`${tipo === 'entrata' ? 'Entrate · ' : ''}${m}`}>
                          {categorie.filter((c) => c.tipo === tipo && c.macro === m).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </optgroup>
                      );
                    })}
                  </select>
                </label>
              )}
              <p className="small muted" style={{ margin: 0 }}>Per collegare la nota a un movimento, apri il movimento e tocca "Aggiungi nota".</p>
            </>
          )}
        </section>
        <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      </main>
    </>
  );
}

// ---------- Note collegate, da mettere nelle altre schermate ----------
export function NoteCollegate({ collegamento, a, titolo = 'Nota integrativa', compatta }: {
  collegamento: CollegamentoNota; a: string; titolo?: string; compatta?: boolean;
}) {
  const s = useStato();
  const note = noteDi(s, collegamento, a);
  if (compatta && note.length === 0) {
    return <button type="button" className="link" style={{ alignSelf: 'flex-start', minHeight: 44 }} onClick={() => nuovaNota(collegamento, a)}>+ Aggiungi nota</button>;
  }
  return (
    <section className="sezione" style={{ gap: 6 }}>
      <div className="sezione-titolo">
        <h2>{titolo}</h2>
        <button type="button" className="link" style={{ minHeight: 44 }} onClick={() => nuovaNota(collegamento, a)}>+ Aggiungi nota</button>
      </div>
      {note.length > 0
        ? <div className="scheda">{note.map((n) => <RigaNota key={n.id} n={n} s={s} senzaCollegamento />)}</div>
        : <div className="small muted">Nessuna nota.</div>}
    </section>
  );
}
