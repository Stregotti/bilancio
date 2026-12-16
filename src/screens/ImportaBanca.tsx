// Import dei movimenti dal file della banca: file → (formato) → revisione → import → verifica del saldo.
import { useMemo, useState, type ReactNode } from 'react';
import { store, useContabilita, useStato, useStatoDi } from '../data/store';
import { MotivoBonifico, OpzioniContiAltri } from '../ui/ContiAltri';
import { PREFISSO_FAMIGLIA, PREFISSO_MEMBRO } from '../data/famiglia';
import type { Conto, Movimento } from '../data/types';
import { euro, euroVisibile, MESI_BREVI, saldoConto } from '../data/calc';
import { Icona, Info, toast, vai } from '../ui/comuni';
import { leggiTabella, type Tabella } from '../importa/leggiFile';
import {
  abbina, aggiornaRegole, aMovimento, classificata, identificativoFile, leggiRighe, nuovaRegola, proponi, proponiMappatura,
  type Abbinamento, type Azione, type Classificazione, type FileBanca, type ImpostazioniImport, type Mappatura, type RigaBanca,
} from '../importa/banca';

const VUOTE: ImpostazioniImport = { mappature: [], regole: [], categorieBanca: {} };
const dataBreve = (d: string) => `${Number(d.slice(8, 10))} ${MESI_BREVI[Number(d.slice(5, 7)) - 1]}`;
const giornoDopo = (d: string) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); };

type Fase =
  | { f: 'file' }
  | { f: 'formato'; tabella: Tabella; riga: number; mappatura: Mappatura; nomeFile: string }
  | { f: 'revisione'; tabella: Tabella; riga: number; mappatura: Mappatura; nomeFile: string; nota?: string }
  | { f: 'fatto'; contoId: string; importati: number; collegati: number; saldoFinale?: number; dataSaldo?: string; dal: string; al: string };

export function ImportaBanca() {
  const [fase, setFase] = useState<Fase>({ f: 'file' });
  const s = useStato();
  const imp = s.impostazioni.importBanca ?? VUOTE;

  async function apri(file: File) {
    try {
      const tabella = await leggiTabella(file);
      const p = proponiMappatura(tabella, imp.mappature);
      if (p.certa) setFase({ f: 'revisione', tabella, riga: p.riga, mappatura: p.mappatura, nomeFile: file.name, nota: p.nota });
      else setFase({ f: 'formato', tabella, riga: p.riga, mappatura: p.mappatura, nomeFile: file.name });
    } catch (e) {
      toast((e as Error).message || 'File non leggibile');
    }
  }

  const testata = (titolo: string, indietro: () => void) => (
    <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <button type="button" className="icona-btn" aria-label="Indietro" onClick={indietro}><Icona nome="sx" /></button>
      <h1 style={{ fontSize: 20, flex: 1 }}>{titolo}</h1>
      <Info a="banca" />
    </header>
  );

  if (fase.f === 'file') return (
    <>
      {testata('Importa dalla banca', () => vai('altro/dati'))}
      <main className="pagina">
        <p className="small muted" style={{ margin: 0 }}>
          Scarica dal sito o dall'app della banca l'elenco movimenti in Excel (.xlsx) o CSV, poi sceglilo qui. Prima di importare vedi ogni movimento, con la categoria proposta; quelli che hai già inserito a mano vengono riconosciuti.
        </p>
        <label className="btn pieno largo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}>
          <Icona nome="piu" size={18} /> Scegli il file
          <input type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) apri(f); }} />
        </label>
        {imp.mappature.length > 0 && (
          <p className="small muted" style={{ margin: 0 }}>Formati già noti: {imp.mappature.map((m) => `${m.nome}${m.contoId ? ` (${s.conti.find((c) => c.id === m.contoId)?.nome ?? ''})` : ''}`).join(', ')}. {imp.regole.length} regole di classificazione imparate.</p>
        )}
      </main>
    </>
  );

  if (fase.f === 'formato') return (
    <>
      {testata('Colonne del file', () => setFase({ f: 'file' }))}
      <main className="pagina"><SceltaColonne fase={fase} conferma={(m) => setFase({ ...fase, f: 'revisione', mappatura: m })} /></main>
    </>
  );

  if (fase.f === 'revisione') return <Revisione key={fase.nomeFile} fase={fase} testata={testata} indietro={() => setFase({ f: 'file' })} fatto={(x) => setFase({ f: 'fatto', ...x })} />;

  // Fatto: riepilogo e verifica del saldo.
  const conto = s.conti.find((c) => c.id === fase.contoId)!;
  return (
    <>
      {testata('Import completato', () => vai('altro/dati'))}
      <main className="pagina">
        <div className="scheda pad" style={{ fontSize: 14 }}>
          <b>{fase.importati} movimenti importati</b> su {conto.nome}{fase.collegati ? `, ${fase.collegati} già presenti riconosciuti` : ''}.
        </div>
        <Riscontro conto={conto} dal={fase.dal} al={fase.al} />
        {fase.saldoFinale !== undefined && fase.dataSaldo && <VerificaSaldo conto={conto} saldo={fase.saldoFinale} data={fase.dataSaldo} />}
        <button type="button" className="btn pieno largo" onClick={() => vai(`movimenti`)}>Vai ai movimenti</button>
        <button type="button" className="btn largo" onClick={() => setFase({ f: 'file' })}>Importa un altro file</button>
      </main>
    </>
  );
}

// ---------- Scelta delle colonne per un formato sconosciuto ----------
function SceltaColonne({ fase, conferma }: { fase: Extract<Fase, { f: 'formato' }>; conferma: (m: Mappatura) => void }) {
  const [m, setM] = useState<Mappatura>(fase.mappatura);
  const [due, setDue] = useState(m.colImporto === undefined);
  const intest = (fase.tabella[fase.riga] ?? []).map((c, i) => String(c ?? '') || `Colonna ${i + 1}`);
  const esempio = fase.tabella.slice(fase.riga + 1, fase.riga + 4);
  const sel = (etichetta: string, campo: keyof Mappatura, facoltativa = false) => (
    <label className="campo">{etichetta}
      <select value={(m[campo] as number | undefined) ?? ''} onChange={(e) => setM({ ...m, [campo]: e.target.value === '' ? undefined : Number(e.target.value) })}>
        {facoltativa && <option value="">—</option>}
        {intest.map((h, i) => <option key={i} value={i}>{h}{esempio[0]?.[i] != null ? ` · es. ${String(esempio[0][i] instanceof Date ? (esempio[0][i] as Date).toLocaleDateString('it-IT') : esempio[0][i]).slice(0, 24)}` : ''}</option>)}
      </select>
    </label>
  );
  return (
    <>
      <p className="small muted" style={{ margin: 0 }}>Non conosco ancora questo file ({fase.nomeFile}). Indica una volta dove sono i dati: la prossima volta lo riconosco da solo.</p>
      <label className="campo">Nome del formato<input value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} placeholder="Es. Banca X" /></label>
      {sel('Data', 'colData')}
      <div className="segmenti">
        <button type="button" aria-pressed={!due} onClick={() => { setDue(false); setM({ ...m, colImporto: m.colImporto ?? 0, colEntrate: undefined, colUscite: undefined }); }}>Un importo con segno</button>
        <button type="button" aria-pressed={due} onClick={() => { setDue(true); setM({ ...m, colImporto: undefined, colEntrate: m.colEntrate ?? 0, colUscite: m.colUscite ?? 0 }); }}>Entrate e uscite</button>
      </div>
      {due ? <>{sel('Entrate', 'colEntrate')}{sel('Uscite', 'colUscite')}</> : sel('Importo', 'colImporto')}
      {sel('Descrizione', 'colDescrizione')}
      {sel('Categoria della banca', 'colCategoria', true)}
      <button type="button" className="interruttore" aria-pressed={!!m.invertiSegno} onClick={() => setM({ ...m, invertiSegno: !m.invertiSegno })}><span className="traccia" />Le spese sono positive (es. estratto conto carta)</button>
      <button type="button" className="btn pieno largo" onClick={() => conferma(m)}>Continua</button>
    </>
  );
}

// ---------- Revisione ----------
type Filtro = 'dafare' | 'nuove' | 'presenti' | 'tutte';

function Revisione({ fase, testata, indietro, fatto }: {
  fase: Extract<Fase, { f: 'revisione' }>;
  testata: (t: string, i: () => void) => ReactNode;
  indietro: () => void;
  fatto: (x: { contoId: string; importati: number; collegati: number; saldoFinale?: number; dataSaldo?: string; dal: string; al: string }) => void;
}) {
  const s = useStato();
  const imp = s.impostazioni.importBanca ?? VUOTE;
  const contiImport = s.conti.filter((c) => c.attivo && c.tipo !== 'contanti');
  const identificativo = identificativoFile(fase.tabella, fase.riga, fase.mappatura);
  const indovina = () => {
    // Prima il numero di conto o carta scritto nel file (già visto, o uguale alle ultime cifre del conto)…
    if (identificativo) {
      const noto = imp.contiPerFile?.[identificativo];
      if (noto && s.conti.some((c) => c.id === noto)) return noto;
      const perCifre = contiImport.filter((c) => c.ultime4 && identificativo.endsWith(c.ultime4.replace(/\D/g, '')));
      if (perCifre.length === 1) return perCifre[0].id;
      return ''; // numero nuovo: chiedo, per non mettere i movimenti di una carta su un'altra dello stesso tipo
    }
    // …poi l'ultimo conto usato con questo formato.
    if (fase.mappatura.contoId && s.conti.some((c) => c.id === fase.mappatura.contoId)) return fase.mappatura.contoId;
    const n = fase.mappatura.nome.toLowerCase();
    return contiImport.find((c) => `${c.nome} ${c.istituto ?? ''}`.toLowerCase().includes(n))?.id ?? '';
  };
  const [contoId, setContoId] = useState(indovina);
  const conto = s.conti.find((c) => c.id === contoId);
  const file: FileBanca | null = useMemo(() => (contoId ? leggiRighe(fase.tabella, fase.riga, fase.mappatura, contoId) : null), [contoId]);
  // Abbinamenti calcolati una volta per conto (non si ricalcolano mentre importo).
  const abbinamenti: Abbinamento[] = useMemo(() => (file && conto ? abbina(file.righe, conto, s.movimenti) : []), [file]);
  const [scelte, setScelte] = useState<Map<number, Classificazione>>(new Map());
  const [forza, setForza] = useState<Set<number>>(new Set());
  const [filtro, setFiltro] = useState<Filtro>('tutte');
  const [aperta, setAperta] = useState<RigaBanca | null>(null);
  const [inCorso, setInCorso] = useState(false);

  const proposte = useMemo(() => new Map((file?.righe ?? []).map((r) => [r.n, proponi(r, contoId, s.conti, s.categorie, imp)])), [file, imp.regole]);
  const scelta = (r: RigaBanca) => scelte.get(r.n) ?? proposte.get(r.n)!;
  const daImportare = (r: RigaBanca) => abbinamenti[r.n]?.stato === 'nuova' || (abbinamenti[r.n]?.stato === 'presente' && forza.has(r.n));

  if (!conto || !file) {
    return (
      <>
        {testata('Importa dalla banca', indietro)}
        <main className="pagina">
          <label className="campo">{identificativo ? `Su quale conto sono questi movimenti? (nel file: …${identificativo.slice(-4)})` : 'Su quale conto sono questi movimenti?'}
            <select value={contoId} onChange={(e) => setContoId(e.target.value)}>
              <option value="">Scegli…</option>
              {contiImport.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        </main>
      </>
    );
  }

  const righe = file.righe;
  const visibili = righe.filter((r) => abbinamenti[r.n].stato !== 'esclusa');
  const conteggi = {
    nuove: visibili.filter((r) => abbinamenti[r.n].stato === 'nuova').length,
    presenti: visibili.filter((r) => abbinamenti[r.n].stato !== 'nuova').length,
    dafare: visibili.filter((r) => daImportare(r) && !classificata(scelta(r))).length,
    escluse: righe.length - visibili.length,
  };
  const daMostrare = visibili.filter((r) =>
    filtro === 'tutte' ? true : filtro === 'nuove' ? abbinamenti[r.n].stato === 'nuova'
      : filtro === 'presenti' ? abbinamenti[r.n].stato !== 'nuova' : daImportare(r) && !classificata(scelta(r)));
  const pronte = visibili.filter((r) => daImportare(r) && classificata(scelta(r)) && scelta(r).azione !== 'salta');
  const daCollegare = visibili.filter((r) => abbinamenti[r.n].stato === 'presente' && !forza.has(r.n)).length;

  function applica(r: RigaBanca, c: Classificazione, simili: boolean) {
    const n = new Map(scelte);
    n.set(r.n, { ...c, origine: 'manuale' });
    if (simili) visibili.forEach((x) => {
      if (x.n !== r.n && x.chiave === r.chiave && daImportare(x) && scelte.get(x.n)?.origine !== 'manuale') {
        n.set(x.n, { ...c, descrizione: c.descrizione === scelta(r).descrizione ? scelta(x).descrizione : c.descrizione, origine: 'manuale' });
      }
    });
    setScelte(n);
    setAperta(null);
  }

  async function importa() {
    if (!conto || !file) return;
    setInCorso(true);
    try {
      const nuovi = pronte.map((r) => aMovimento(r, scelta(r), conto));
      // Movimenti già inseriti a mano: li collego alla riga della banca, così la prossima volta li riconosco subito.
      const collegati = visibili
        .filter((r) => abbinamenti[r.n].stato === 'presente' && !forza.has(r.n))
        .map((r) => ({ r, m: s.movimenti.find((x) => x.id === abbinamenti[r.n].movimentoId) }))
        .filter((x): x is { r: RigaBanca; m: Movimento } => !!x.m && !x.m.rifBanca)
        .map(({ r, m }) => ({ ...m, rifBanca: r.rif, testoBanca: r.testo }));
      await store.salvaMovimenti([...nuovi, ...collegati]);
      // Regole: ogni classificazione confermata (anche "salta") vale per le prossime volte.
      const nuoveRegole = visibili.filter((r) => daImportare(r) && classificata(scelta(r))).map((r) => nuovaRegola(r, scelta(r)));
      const mappature = [...imp.mappature.filter((m) => m.firma !== file.mappatura.firma), { ...file.mappatura, contoId: conto.id }];
      const contiPerFile = file.identificativo ? { ...(imp.contiPerFile ?? {}), [file.identificativo]: conto.id } : imp.contiPerFile;
      await store.salvaImpostazioni({ importBanca: { ...imp, mappature, contiPerFile, regole: aggiornaRegole(imp.regole, nuoveRegole) } });
      const date = righe.map((r) => r.dataContabile).sort();
      fatto({
        contoId: conto.id, importati: nuovi.length, collegati: collegati.length, saldoFinale: file.saldoFinale, dataSaldo: file.dataSaldo,
        dal: date[0] > conto.dataSaldoIniziale ? date[0] : conto.dataSaldoIniziale, al: file.dataSaldo ?? date[date.length - 1],
      });
    } catch (e) {
      toast(`Import non riuscito: ${(e as Error).message}`);
      setInCorso(false);
    }
  }

  const nomeCat = new Map(s.categorie.map((c) => [c.id, c.nome]));
  const famC = useStatoDi('famiglia').conti;
  const nomeConto = new Map([...s.conti.map((c) => [c.id, c.nome] as const), ...famC.map((c) => ['f:' + c.id, `${c.nome} (Famiglia)`] as const)]);
  const etichetta = (r: RigaBanca) => {
    const a = abbinamenti[r.n];
    if (a.stato !== 'nuova' && !forza.has(r.n)) {
      const m = s.movimenti.find((x) => x.id === a.movimentoId);
      return { t: a.stato === 'importata' ? 'Già importato' : `Già presente${m ? `: ${m.descrizione || nomeCat.get(m.categoriaId ?? '') || 'giroconto'}, ${dataBreve(m.data)}` : ''}`, c: 'muted' };
    }
    const c = scelta(r);
    if (c.azione === 'salta') return { t: 'Non importare', c: 'muted' };
    if (!classificata(c)) return { t: 'Da classificare', c: 'bad-text' };
    if (c.azione === 'giroconto') return { t: `Giroconto ${r.importo < 0 ? '→' : '←'} ${nomeConto.get(c.contoAltroId!) ?? ''}`, c: '' };
    const rett = (c.azione === 'spesa') === (r.importo > 0);
    return { t: `${nomeCat.get(c.categoriaId!) ?? ''}${rett ? ' · rettifica' : ''}`, c: '' };
  };

  return (
    <>
      {testata(`Importa · ${conto.nome}`, indietro)}
      <main className="pagina" style={{ paddingBottom: 'calc(170px + var(--safe-bottom))' }}>
        <label className="campo">Conto
          <select value={contoId} onChange={(e) => { setContoId(e.target.value); setScelte(new Map()); setForza(new Set()); }}>
            {contiImport.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <div className="small muted">
          {righe.length} righe nel file{conteggi.escluse ? ` · ${conteggi.escluse} precedenti al saldo iniziale del ${dataBreve(conto.dataSaldoIniziale)} ${conto.dataSaldoIniziale.slice(0, 4)}, ignorate` : ''}.
        </div>
        <div className="chips">
          {([['tutte', `Tutte ${visibili.length}`], ['dafare', `Da classificare ${conteggi.dafare}`], ['nuove', `Nuove ${conteggi.nuove}`], ['presenti', `Già presenti ${conteggi.presenti}`]] as [Filtro, string][]).map(([v, t]) => (
            <button type="button" key={v} className="chip" aria-pressed={filtro === v} onClick={() => setFiltro(v)}>{t}</button>
          ))}
        </div>
        {daMostrare.length === 0 && <div className="scheda vuoto">{filtro === 'dafare' ? 'Tutto classificato.' : 'Nessuna riga.'}</div>}
        {daMostrare.length > 0 && (
          <div className="scheda">
            {daMostrare.map((r) => {
              const e = etichetta(r);
              const att = daImportare(r) && scelta(r).azione !== 'salta';
              return (
                <button type="button" key={r.n} className="riga" onClick={() => setAperta(r)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left', opacity: att ? 1 : 0.55 }}>
                  <div className="corpo">
                    <div className="titolo">{scelta(r).descrizione || r.controparte}</div>
                    <div className="sotto">{dataBreve(r.data)} · <span className={e.c}>{e.t}</span></div>
                  </div>
                  <div className={`importo num ${r.importo > 0 ? 'ok-text' : ''}`}>{r.importo > 0 ? '+' : '−'}{euro(Math.abs(r.importo))}</div>
                </button>
              );
            })}
          </div>
        )}
      </main>
      <div className="piede-import">
        <button type="button" className="btn pieno largo" disabled={inCorso || (pronte.length === 0 && daCollegare === 0)} onClick={importa}>
          {inCorso ? 'Import in corso…' : pronte.length === 0 && daCollegare > 0 ? `Conferma ${daCollegare} già present${daCollegare === 1 ? 'e' : 'i'}` : `Importa ${pronte.length} moviment${pronte.length === 1 ? 'o' : 'i'}`}
        </button>
        <div className="small muted" style={{ textAlign: 'center', minHeight: 18 }}>
          {conteggi.dafare > 0 ? `${conteggi.dafare} da classificare: restano fuori finché non scegli` : 'I già presenti vengono collegati, non duplicati'}
        </div>
      </div>
      {aperta && (
        <SchedaRiga r={aperta} c={scelta(aperta)} conto={conto} abb={abbinamenti[aperta.n]} forzata={forza.has(aperta.n)}
          simili={visibili.filter((x) => x.chiave === aperta.chiave && x.n !== aperta.n && daImportare(x)).length}
          chiudi={() => setAperta(null)} applica={applica}
          alternaForza={() => { const f = new Set(forza); if (f.has(aperta.n)) f.delete(aperta.n); else f.add(aperta.n); setForza(f); setAperta(null); }} />
      )}
    </>
  );
}

// ---------- Scheda di una riga: classificazione ----------
function SchedaRiga({ r, c, conto, abb, forzata, simili, chiudi, applica, alternaForza }: {
  r: RigaBanca; c: Classificazione; conto: Conto; abb: Abbinamento; forzata: boolean; simili: number;
  chiudi: () => void; applica: (r: RigaBanca, c: Classificazione, simili: boolean) => void; alternaForza: () => void;
}) {
  const s = useStato();
  const [azione, setAzione] = useState<Azione>(c.azione);
  const [categoriaId, setCategoriaId] = useState(c.categoriaId ?? '');
  const [contoAltroId, setContoAltroId] = useState(c.contoAltroId ?? '');
  const [causale, setCausale] = useState<Movimento['causale']>(c.causale ?? 'altro');
  const [descrizione, setDescrizione] = useState(c.descrizione);
  const [tutte, setTutte] = useState(true);
  const tipoCat = azione === 'entrata' ? 'entrata' : 'spesa';
  const categorie = s.categorie.filter((x) => x.tipo === tipoCat && (x.attiva !== false || x.id === categoriaId));
  const macro = [...new Set(categorie.map((x) => x.macro))];
  const presente = abb.stato !== 'nuova' && !forzata;
  const m = abb.movimentoId ? s.movimenti.find((x) => x.id === abb.movimentoId) : undefined;
  const rett = azione === 'spesa' ? r.importo > 0 : azione === 'entrata' ? r.importo < 0 : false;
  const contab = useContabilita();
  // Giroconto con un conto dell'altra contabilità (conto della Famiglia, o conto personale di un componente).
  const altro = contoAltroId.startsWith(PREFISSO_FAMIGLIA) || contoAltroId.startsWith(PREFISSO_MEMBRO);
  const conMotivo = altro && ((contab === 'personale' && r.importo > 0) || (contab === 'famiglia' && r.importo < 0));

  function conferma() {
    if ((azione === 'spesa' || azione === 'entrata') && !categoriaId) return toast('Scegli la categoria');
    if (azione === 'giroconto' && !contoAltroId) return toast('Scegli l\'altro conto');
    applica(r, { azione, categoriaId: azione === 'spesa' || azione === 'entrata' ? categoriaId : undefined, contoAltroId: azione === 'giroconto' ? contoAltroId : undefined, causale: azione === 'giroconto' ? causale : undefined, descrizione: descrizione.trim() || r.controparte, origine: 'manuale' }, tutte && simili > 0);
  }

  return (
    <div className="velo" onClick={chiudi}>
      <div className="foglio-basso" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Classifica movimento">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <b style={{ fontSize: 16 }}>{r.controparte}</b>
          <b className={`num ${r.importo > 0 ? 'ok-text' : ''}`} style={{ whiteSpace: 'nowrap' }}>{r.importo > 0 ? '+' : '−'}{euroVisibile(Math.abs(r.importo), true)}</b>
        </div>
        <div className="small muted">{dataBreve(r.data)} {r.data.slice(0, 4)}{r.data !== r.dataContabile ? ` · registrato il ${dataBreve(r.dataContabile)}` : ''}{r.categoriaBanca ? ` · per la banca: ${r.categoriaBanca}` : ''}</div>
        <div className="small" style={{ background: 'var(--bg)', borderRadius: 8, padding: '8px 10px', maxHeight: 74, overflow: 'auto', color: 'var(--muted)' }}>{r.testo}</div>

        {presente ? (
          <>
            <div className="scheda pad small" style={{ fontSize: 13 }}>
              {abb.stato === 'importata' ? 'Questa riga è già stata importata' : 'Sembra già inserito a mano'}{m ? <>: <b>{m.descrizione || s.categorie.find((x) => x.id === m.categoriaId)?.nome || 'giroconto'}</b> del {dataBreve(m.data)}, {euroVisibile(Math.abs(m.importo), true)}.</> : '.'}
            </div>
            {abb.stato === 'presente' && <button type="button" className="btn largo" onClick={alternaForza}>Non è lo stesso: importalo comunque</button>}
            <button type="button" className="btn pieno largo" onClick={chiudi}>Ok</button>
          </>
        ) : (
          <>
            {forzata && <button type="button" className="link" style={{ alignSelf: 'flex-start', minHeight: 36 }} onClick={alternaForza}>È lo stesso già inserito: non importarlo</button>}
            <div className="segmenti">
              {(['spesa', 'entrata', 'giroconto', 'salta'] as Azione[]).map((a) => (
                <button type="button" key={a} aria-pressed={azione === a} onClick={() => { setAzione(a); if ((a === 'entrata') !== (azione === 'entrata')) setCategoriaId(''); }}>
                  {a === 'salta' ? 'Salta' : a.charAt(0).toUpperCase() + a.slice(1)}
                </button>
              ))}
            </div>
            {(azione === 'spesa' || azione === 'entrata') && (
              <label className="campo">Categoria{rett ? ' (rettifica: riduce questa voce)' : ''}
                <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
                  <option value="">Scegli…</option>
                  {macro.map((mm) => (
                    <optgroup key={mm} label={mm}>
                      {categorie.filter((x) => x.macro === mm).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            {azione === 'giroconto' && (
              <>
                <label className="campo">{r.importo < 0 ? `Da ${conto.nome} verso` : `Verso ${conto.nome} da`}
                  <select value={contoAltroId} onChange={(e) => setContoAltroId(e.target.value)}>
                    <option value="">Scegli…</option>
                    {s.conti.filter((x) => x.id !== conto.id && (x.attivo || x.id === contoAltroId)).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    <OpzioniContiAltri contabilita={contab} />
                  </select>
                </label>
                {conMotivo && <MotivoBonifico valore={causale === 'rimborso_componente' ? 'rimborso' : 'restituzione'} onCambia={(v) => setCausale(v === 'rimborso' ? 'rimborso_componente' : 'restituzione_contributo')} />}
                {altro && !conMotivo && <div className="small muted">{contab === 'personale' ? 'Verso un conto della Famiglia: conta come contributo alla Famiglia.' : 'Dal conto personale di un componente: è un suo contributo alla Famiglia.'}</div>}
                {!altro && <div className="chips">
                  {([['addebito_carta', 'Addebito carta'], ['contributo_famiglia', 'Contributo Famiglia'], ['prelievo', 'Prelievo'], ['altro', 'Altro']] as const).map(([v, t]) => (
                    <button type="button" key={v} className="chip" aria-pressed={causale === v} onClick={() => setCausale(v)}>{t}</button>
                  ))}
                </div>}
              </>
            )}
            {azione !== 'salta' && <label className="campo">Descrizione<input value={descrizione} onChange={(e) => setDescrizione(e.target.value)} /></label>}
            {simili > 0 && (
              <button type="button" className="interruttore" aria-pressed={tutte} onClick={() => setTutte(!tutte)}><span className="traccia" />Applica anche alle altre {simili} righe simili</button>
            )}
            <p className="small muted" style={{ margin: 0 }}>La scelta viene ricordata per i prossimi import.</p>
            <div className="due">
              <button type="button" className="btn bordo" onClick={chiudi}>Annulla</button>
              <button type="button" className="btn pieno" onClick={conferma}>Conferma</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Riscontro: movimenti dell'app senza corrispondenza nel file della banca ----------
function Riscontro({ conto, dal, al }: { conto: Conto; dal: string; al: string }) {
  const s = useStato();
  const nomeCat = new Map(s.categorie.map((c) => [c.id, c.nome]));
  const soloApp = s.movimenti
    .filter((m) => !m.eliminato && !m.rifBanca && m.data >= dal && m.data <= al && (m.contoId === conto.id || m.contoDestId === conto.id))
    .sort((a, b) => a.data.localeCompare(b.data));
  return (
    <section className="sezione" style={{ gap: 6 }}>
      <h2>Riscontro con la banca, {dataBreve(dal)} – {dataBreve(al)}</h2>
      {soloApp.length === 0
        ? <div className="scheda pad ok-text" style={{ fontSize: 14 }}><b>Tutto combacia:</b> ogni movimento dell'app su {conto.nome} in questo periodo è anche nel file della banca.</div>
        : (
          <>
            <p className="small muted" style={{ margin: 0 }}>Questi movimenti sono nell'app ma non nel file: spese che la banca non ha ancora registrato, oppure da controllare (importo o conto diverso).</p>
            <div className="scheda">{soloApp.map((m) => {
              const entra = (m.tipo === 'entrata' && m.contoId === conto.id) || (m.tipo === 'giroconto' && m.contoDestId === conto.id);
              const v = (entra ? 1 : -1) * m.importo;
              return (
                <button type="button" key={m.id} className="riga" onClick={() => vai(`nuovo?id=${m.id}`)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                  <div className="corpo"><div className="titolo">{m.descrizione || nomeCat.get(m.categoriaId ?? '') || 'Giroconto'}</div><div className="sotto">{dataBreve(m.data)}</div></div>
                  <div className={`importo num ${v > 0 ? 'ok-text' : ''}`}>{v > 0 ? '+' : '−'}{euro(Math.abs(v))}</div>
                </button>
              );
            })}</div>
          </>
        )}
    </section>
  );
}

// ---------- Saldo indicato dalla banca (solo informativo) ----------
function VerificaSaldo({ conto, saldo, data }: { conto: Conto; saldo: number; data: string }) {
  const s = useStato();
  const app = saldoConto(conto, s.movimenti, giornoDopo(data));
  const diff = Math.round((saldo - app) * 100) / 100;
  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
      <b>Saldo al {dataBreve(data)} {data.slice(0, 4)}</b>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Secondo la banca</span><span className="num">{euro(saldo, true)}</span></div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Nell'app</span><span className="num">{euro(app, true)}</span></div>
      {Math.abs(diff) < 0.005 ? <div className="ok-text"><b>Coincidono.</b></div> : (
        <p className="small muted" style={{ margin: 0 }}>Differenza {diff > 0 ? '+' : ''}{euro(diff, true)}: l'app registra le spese quando le fai, la banca quando le contabilizza, quindi i due saldi possono non coincidere. Conta che i movimenti combacino.</p>
      )}
    </section>
  );
}
