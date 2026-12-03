// Patrimonio: netto, composizione per classe, cuscinetti di disponibilità, posizioni con capitale e andamento.
import { useMemo, useState } from 'react';
import { store, useContabilita, useStato, useStatoDi } from '../data/store';
import type { ClassePatrimonio, PianoRate, Posizione } from '../data/types';
import { contoEconomico, euro, euroVisibile, MESI_BREVI, nelPeriodo, saldoConto } from '../data/calc';
import {
  andamento, attive, COLORI_CLASSI, NOMI_CLASSI, oggiIso, piano as pianoRate, ratePagate, residuo, riepilogo, valore, valorePrudente, type ClasseRiepilogo,
} from '../data/patrimonio';
import { Icona, TestataChiara, toast, useRotta, vai } from '../ui/comuni';
import { StatoConti } from './Altro';
import { leggiTabella } from '../importa/leggiFile';
import { abbinaTitoli, conValore, riconosciValori, type FileValori, type Proposta } from '../importa/valori';
import { cifreNascoste } from '../data/privacy';

const dataBreve = (d?: string) => (d ? `${Number(d.slice(8, 10))} ${MESI_BREVI[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '—');
const giorniDa = (d?: string) => (d ? (Date.now() - Date.parse(`${d}T12:00:00`)) / 86400000 : Infinity);
const STATI = { viva: '🟢 Viva', osservazione: '🟡 In osservazione', compromessa: '🔴 Compromessa' } as const;
const NOMI_CLASSE_POS: Record<ClassePatrimonio, string> = {
  investimenti: 'Investimenti', startup: 'Start-up', previdenza: 'Previdenza', immobiliare: 'Immobile', debito: 'Mutuo o prestito', altro: 'Altro',
};

function Testata({ titolo, indietro }: { titolo: string; indietro: () => void }) {
  return (
    <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <button type="button" className="icona-btn" aria-label="Indietro" onClick={indietro}><Icona nome="sx" /></button>
      <h1 style={{ fontSize: 20, flex: 1 }}>{titolo}</h1>
    </header>
  );
}

/** Spesa media mensile degli ultimi 12 mesi (spese + contributi alla Famiglia), per tradurre i cuscinetti in mesi. */
function spesaMensile(movimenti: Parameters<typeof nelPeriodo>[0], categorie: Parameters<typeof contoEconomico>[1]): number {
  const fine = oggiIso();
  const d = new Date(); d.setFullYear(d.getFullYear() - 1);
  const ce = contoEconomico(nelPeriodo(movimenti, { inizio: d.toISOString().slice(0, 10), fine }), categorie);
  return (ce.spese + ce.contributiFamiglia) / 12;
}

function Torta({ parti }: { parti: { k: ClasseRiepilogo; v: number }[] }) {
  const pos = parti.filter((p) => p.v > 0);
  const tot = pos.reduce((t, p) => t + p.v, 0) || 1;
  let a = -Math.PI / 2;
  const R = 54, r = 34, c = 60;
  return (
    <svg viewBox="0 0 120 120" width="132" height="132" role="img" aria-label="Composizione del patrimonio">
      {pos.map((p) => {
        const da = (p.v / tot) * Math.PI * 2;
        const a2 = a + da;
        const grande = da > Math.PI ? 1 : 0;
        const pt = (ang: number, rr: number) => `${c + rr * Math.cos(ang)} ${c + rr * Math.sin(ang)}`;
        const d = da >= Math.PI * 2 - 1e-6
          ? `M ${pt(0, R)} A ${R} ${R} 0 1 1 ${pt(Math.PI, R)} A ${R} ${R} 0 1 1 ${pt(0, R)} M ${pt(0, r)} A ${r} ${r} 0 1 0 ${pt(Math.PI, r)} A ${r} ${r} 0 1 0 ${pt(0, r)}`
          : `M ${pt(a, R)} A ${R} ${R} 0 ${grande} 1 ${pt(a2, R)} L ${pt(a2, r)} A ${r} ${r} 0 ${grande} 0 ${pt(a, r)} Z`;
        a = a2;
        return <path key={p.k} d={d} fill={COLORI_CLASSI[p.k]} stroke="#fff" strokeWidth="1" />;
      })}
    </svg>
  );
}

/** Torta del patrimonio per classe con il netto: nella pagina Patrimonio e nel Report. */
export function ComposizionePatrimonio() {
  const s = useStato();
  const contab = useContabilita();
  const fam = useStatoDi('famiglia');
  const membri = fam.impostazioni.membri?.length ?? 0;
  const r = useMemo(() => riepilogo(s, contab === 'personale' && membri ? { famiglia: fam, quotaFamiglia: 1 / membri } : {}),
    [s.conti, s.movimenti, s.patrimonio, fam.conti, fam.movimenti, fam.patrimonio, contab]);
  const parti = (Object.keys(r.perClasse) as ClasseRiepilogo[]).map((k) => ({ k, v: r.perClasse[k] })).filter((p) => Math.abs(p.v) > 0.5);
  const totPos = parti.filter((p) => p.v > 0).reduce((t, p) => t + p.v, 0) || 1;
  return (
    <section className="scheda pad" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <Torta parti={parti} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="small muted">Patrimonio netto{contab === 'famiglia' ? ' della Famiglia' : ''}</div>
        <div className="num" style={{ fontSize: 26, fontWeight: 700 }}>{euro(r.netto)}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 6 }}>
          {parti.map((p) => (
            <div key={p.k} className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: COLORI_CLASSI[p.k], flex: '0 0 auto' }} />
              <span style={{ flex: 1 }}>{NOMI_CLASSI[p.k]}</span>
              <span className="num">{p.v > 0 && !cifreNascoste() ? `${Math.round((p.v / totPos) * 100)}%` : euro(p.v)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------- Schermata principale: Patrimonio e Conti ----------
export function Patrimonio({ conti = false }: { conti?: boolean }) {
  const [scheda, setScheda] = useState<'patrimonio' | 'conti'>(conti ? 'conti' : 'patrimonio');
  return (
    <>
      <TestataChiara titolo="Patrimonio">
        <div className="schede" role="tablist">
          <button type="button" role="tab" aria-selected={scheda === 'patrimonio'} onClick={() => setScheda('patrimonio')}>Patrimonio</button>
          <button type="button" role="tab" aria-selected={scheda === 'conti'} onClick={() => setScheda('conti')}>Conti</button>
        </div>
      </TestataChiara>
      {scheda === 'patrimonio' ? <VistaPatrimonio vaiConti={() => setScheda('conti')} /> : <main className="pagina"><StatoConti /></main>}
    </>
  );
}

function VistaPatrimonio({ vaiConti }: { vaiConti: () => void }) {
  const s = useStato();
  const contab = useContabilita();
  const fam = useStatoDi('famiglia');
  const [chiuse, setChiuse] = useState(false);
  const membri = fam.impostazioni.membri?.length ?? 0;
  const r = useMemo(() => riepilogo(s, contab === 'personale' && membri ? { famiglia: fam, quotaFamiglia: 1 / membri } : {}),
    [s.conti, s.movimenti, s.patrimonio, fam.conti, fam.movimenti, fam.patrimonio, contab]);
  const mensile = useMemo(() => spesaMensile(s.movimenti, s.categorie), [s.movimenti, s.categorie]);
  const mesi = (v: number) => (mensile > 0 ? `${(v / mensile).toFixed(1).replace('.', ',')} mesi di spese` : '');
  const pos = attive(s.patrimonio);
  const vecchie = pos.filter((p) => p.classe !== 'debito' && giorniDa(p.dataValore) > 92);
  const gruppi: { titolo: string; classi: ClassePatrimonio[] }[] = [
    { titolo: 'Investimenti', classi: ['investimenti'] }, { titolo: 'Start-up', classi: ['startup'] },
    { titolo: 'Previdenza', classi: ['previdenza'] }, { titolo: 'Immobiliare', classi: ['immobiliare', 'debito'] }, { titolo: 'Altro', classi: ['altro'] },
  ];
  const chiusePos = s.patrimonio.filter((p) => !p.eliminato && p.chiusa);

  return (
    <>
      <main className="pagina">
        <ComposizionePatrimonio />

        <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <b style={{ fontSize: 14 }}>Quanto puoi usare</b>
          {[['Liquidità di emergenza', r.liquidita, 'conti correnti e contanti, meno le carte'], ['Disponibilità', r.disponibilita, '+ conti deposito e investimenti svincolabili']].map(([t, v, sotto]) => (
            <div key={t as string}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{t}</span><b className="num">{euro(v as number)}</b></div>
              <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{sotto}</span><span>{mesi(v as number)}</span></div>
            </div>
          ))}
          {contab === 'famiglia' && r.vincolato > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, borderTop: '1px solid var(--line-soft)', paddingTop: 8 }}><span>Vincolato ({[...new Set(pos.filter((p) => p.vincolataPer).map((p) => p.vincolataPer))].join(', ')})</span><b className="num">{euro(r.vincolato)}</b></div>}
          {contab === 'personale' && r.perClasse.famiglia !== 0 && <p className="small muted" style={{ margin: 0 }}>La quota Famiglia ({membri ? Math.round(100 / membri) : 0}%) è il patrimonio netto della Famiglia senza i fondi vincolati: le posizioni della Famiglia non sono mai anche qui.</p>}
        </section>

        {vecchie.length > 0 && <div className="avviso-famiglia small">{vecchie.length} posizion{vecchie.length === 1 ? 'e' : 'i'} non aggiornat{vecchie.length === 1 ? 'a' : 'e'} da più di 3 mesi: {vecchie.slice(0, 4).map((p) => p.nome).join(', ')}{vecchie.length > 4 ? '…' : ''}.</div>}

        <div className="due">
          <button type="button" className="btn" onClick={() => vai('altro/valori')}>Aggiorna da file</button>
          <button type="button" className="btn" onClick={() => vai('altro/posizione')}>Nuova posizione</button>
        </div>

        <section className="sezione" style={{ gap: 6 }}>
          <div className="sezione-titolo"><h2>Liquidità e conti</h2><button type="button" className="link" onClick={vaiConti}>Dettaglio conti</button></div>
          <div className="scheda">
            {s.conti.filter((c) => c.attivo && c.nelPatrimonio).map((c) => (
              <div key={c.id} className="riga"><div className="corpo"><div className="titolo">{c.nome}</div><div className="sotto">{c.tipo === 'deposito' ? 'Conto deposito' : c.membro ? 'Debito verso il componente' : c.tipo === 'carta' ? 'Carta' : 'Liquidità'}</div></div><div className="importo num">{euro(saldoConto(c, s.movimenti))}</div></div>
            ))}
            {contab === 'personale' && r.perClasse.famiglia !== 0 && <div className="riga"><div className="corpo"><div className="titolo">Quota Famiglia</div><div className="sotto">Patrimonio netto della Famiglia, senza i fondi vincolati</div></div><div className="importo num">{euro(r.perClasse.famiglia)}</div></div>}
          </div>
        </section>

        {gruppi.map((g) => {
          const lista = pos.filter((p) => g.classi.includes(p.classe)).sort((a, b) => (a.classe === 'debito' ? 1 : 0) - (b.classe === 'debito' ? 1 : 0) || (a.ordine ?? 0) - (b.ordine ?? 0) || valore(b) - valore(a));
          if (!lista.length) return null;
          const tot = lista.reduce((t, p) => t + valorePrudente(p), 0);
          const cap = lista.filter((p) => p.capitale !== undefined && p.classe !== 'debito').reduce((t, p) => t + (p.capitale ?? 0), 0);
          const val = lista.filter((p) => p.capitale !== undefined && p.classe !== 'debito').reduce((t, p) => t + valore(p), 0);
          return (
            <section key={g.titolo} className="sezione" style={{ gap: 6 }}>
              <div className="sezione-titolo"><h2>{g.titolo}</h2><span className="small num">{euro(tot)}{cap > 0 && g.titolo !== 'Immobiliare' ? ` · ${val - cap >= 0 ? '+' : '−'}${euro(Math.abs(val - cap))}` : ''}</span></div>
              <div className="scheda">{lista.map((p) => <RigaPosizione key={p.id} p={p} />)}</div>
              {g.titolo === 'Start-up' && r.possibileRecupero > 0 && <p className="small muted" style={{ margin: 0 }}>Le start-up compromesse non contano nel patrimonio: possibile recupero stimato {euro(r.possibileRecupero)}.</p>}
            </section>
          );
        })}

        {chiusePos.length > 0 && (
          <>
            <button type="button" className="link" style={{ minHeight: 44, alignSelf: 'flex-start' }} onClick={() => setChiuse(!chiuse)}>{chiuse ? 'Nascondi' : 'Mostra'} le posizioni chiuse ({chiusePos.length})</button>
            {chiuse && <div className="scheda">{chiusePos.map((p) => <RigaPosizione key={p.id} p={p} />)}</div>}
          </>
        )}
      </main>
    </>
  );
}

function RigaPosizione({ p }: { p: Posizione }) {
  const a = andamento(p);
  const v = valore(p);
  const sotto = [
    p.classe === 'startup' && p.statoStartup ? STATI[p.statoStartup] : '',
    p.classe === 'debito' && p.piano ? `${p.piano.numeroRate - ratePagate(p.piano, oggiIso())} rate da ${euro(p.piano.rata, true)}` : '',
    p.tipo, p.piattaforma, p.vincolataPer ? `vincolato per ${p.vincolataPer}` : '',
    p.classe !== 'debito' ? (p.dataValore ? `${giorniDa(p.dataValore) > 92 ? '⚠ ' : ''}valore al ${dataBreve(p.dataValore)}` : 'valore da aggiornare') : '',
  ].filter(Boolean).join(' · ');
  return (
    <button type="button" className="riga" onClick={() => vai(`altro/posizione?id=${p.id}`)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
      <div className="corpo"><div className="titolo">{p.nome}</div><div className="sotto">{sotto}</div></div>
      <div style={{ textAlign: 'right' }}>
        <div className="importo num">{euro(v)}</div>
        {a !== null && <div className={`small num ${a >= 0 ? 'ok-text' : 'bad-text'}`}>{a >= 0 ? '+' : '−'}{euro(Math.abs(a))}</div>}
      </div>
    </button>
  );
}

// ---------- Scheda di una posizione ----------
export function SchedaPosizione() {
  const s = useStato();
  const { parametri } = useRotta();
  const id = parametri.get('id');
  const es = id ? s.patrimonio.find((p) => p.id === id) : undefined;
  const [p, setP] = useState<Partial<Posizione>>(es ?? { classe: 'investimenti', svincolabile: true });
  const [nuovoValore, setNuovoValore] = useState('');
  const [dataValore, setDataValore] = useState(oggiIso());
  const set = (x: Partial<Posizione>) => setP({ ...p, ...x });
  const num = (t: string) => (t.trim() === '' ? undefined : Number(t.replace(/\./g, '').replace(',', '.')));
  const piano = p.piano ?? { importo: 0, tassoAnnuo: 0, numeroRate: 0, rata: 0, primaRata: oggiIso() };
  const setPiano = (x: Partial<PianoRate>) => set({ piano: { ...piano, ...x } });
  const indietro = () => (history.length > 1 ? history.back() : vai('patrimonio'));

  async function salva() {
    if (!p.nome?.trim()) return toast('Dai un nome alla posizione');
    let pos = { ...(es ?? {}), ...p, id: es?.id ?? `pos-${Date.now().toString(36)}`, nome: p.nome.trim() } as Posizione;
    const v = num(nuovoValore);
    if (v !== undefined && Number.isFinite(v)) pos = conValore(pos, v, dataValore);
    if (pos.classe !== 'debito') { delete pos.piano; }
    await store.salvaPosizioni([pos]);
    toast('Posizione salvata');
    indietro();
  }
  async function elimina() {
    if (!es || !confirm('Eliminare questa posizione? (Se è solo venduta o scaduta, meglio segnarla come chiusa.)')) return;
    await store.salvaPosizioni([{ ...es, eliminato: true }]);
    indietro();
  }

  const immobili = attive(s.patrimonio).filter((x) => x.classe === 'immobiliare');
  const categorieSpesa = s.categorie.filter((c) => c.tipo === 'spesa' && c.attiva);
  const debito = p.classe === 'debito';
  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={indietro}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>{es ? es.nome : 'Nuova posizione'}</h1>
        {es && <button type="button" className="icona-btn" aria-label="Elimina" onClick={elimina} style={{ color: 'var(--bad-text)' }}><Icona nome="cestino" /></button>}
      </header>
      <main className="pagina">
        <label className="campo">Nome<input value={p.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></label>
        <label className="campo">Classe
          <select value={p.classe} onChange={(e) => set({ classe: e.target.value as ClassePatrimonio })}>
            {(Object.keys(NOMI_CLASSE_POS) as ClassePatrimonio[]).map((k) => <option key={k} value={k}>{NOMI_CLASSE_POS[k]}</option>)}
          </select>
        </label>
        <div className="due">
          <label className="campo">Tipo<input value={p.tipo ?? ''} onChange={(e) => set({ tipo: e.target.value || undefined })} placeholder="Es. ETF, Azioni" /></label>
          <label className="campo">Dove<input value={p.piattaforma ?? ''} onChange={(e) => set({ piattaforma: e.target.value || undefined })} placeholder="Banca o piattaforma" /></label>
        </div>

        {debito ? (
          <>
            <h2>Piano di rimborso</h2>
            <div className="due">
              <label className="campo">Importo iniziale<input inputMode="decimal" value={piano.importo || ''} onChange={(e) => setPiano({ importo: num(e.target.value) ?? 0 })} /></label>
              <label className="campo">Tasso annuo %<input inputMode="decimal" value={piano.tassoAnnuo ? String(Math.round(piano.tassoAnnuo * 10000) / 100).replace('.', ',') : ''} onChange={(e) => setPiano({ tassoAnnuo: (num(e.target.value) ?? 0) / 100 })} /></label>
              <label className="campo">Numero rate<input inputMode="numeric" value={piano.numeroRate || ''} onChange={(e) => setPiano({ numeroRate: num(e.target.value) ?? 0 })} /></label>
              <label className="campo">Rata<input inputMode="decimal" value={piano.rata || ''} onChange={(e) => setPiano({ rata: num(e.target.value) ?? 0 })} /></label>
            </div>
            <label className="campo">Prima rata<input type="date" value={piano.primaRata} onChange={(e) => setPiano({ primaRata: e.target.value })} /></label>
            {piano.importo > 0 && piano.numeroRate > 0 && (
              <div className="scheda pad small" style={{ fontSize: 13 }}>
                Debito residuo oggi: <b>{euroVisibile(residuo(piano), true)}</b> · rate pagate {ratePagate(piano, oggiIso())} di {piano.numeroRate}
                {(() => { const prossima = pianoRate(piano)[ratePagate(piano, oggiIso())]; return prossima ? <> · prossima rata {dataBreve(prossima.data)}: {euroVisibile(prossima.capitale, true)} capitale + {euroVisibile(prossima.interessi, true)} interessi</> : null; })()}
              </div>
            )}
            <label className="campo">Casa a cui si riferisce
              <select value={p.collegataA ?? ''} onChange={(e) => set({ collegataA: e.target.value || undefined })}>
                <option value="">Nessuna</option>
                {immobili.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </label>
            <label className="campo">Categoria delle rate (la quota capitale non è una spesa)
              <select value={p.categoriaRataId ?? ''} onChange={(e) => set({ categoriaRataId: e.target.value || undefined })}>
                <option value="">Nessuna</option>
                {categorieSpesa.map((c) => <option key={c.id} value={c.id}>{c.macro} · {c.nome}</option>)}
              </select>
            </label>
            <label className="campo">Dividi le rate da<input type="date" value={p.separaRateDal ?? ''} onChange={(e) => set({ separaRateDal: e.target.value || undefined })} /></label>
          </>
        ) : (
          <>
            {p.classe !== 'previdenza' && (
              <label className="campo">Capitale investito (resta fisso)<input inputMode="decimal" value={p.capitale ?? ''} onChange={(e) => set({ capitale: num(e.target.value) })} /></label>
            )}
            <div className="scheda pad small" style={{ fontSize: 13 }}>
              Valore attuale: <b>{p.valore !== undefined ? euroVisibile(p.valore, true) : '—'}</b>{p.dataValore ? ` al ${dataBreve(p.dataValore)}` : ''}
              {p.capitale !== undefined && p.valore !== undefined && p.classe !== 'previdenza' ? <> · andamento <b className={p.valore >= p.capitale ? 'ok-text' : 'bad-text'}>{p.valore >= p.capitale ? '+' : '−'}{euroVisibile(Math.abs(p.valore - p.capitale), true)}</b></> : null}
            </div>
            <div className="due">
              <label className="campo">Nuovo valore<input inputMode="decimal" value={nuovoValore} onChange={(e) => setNuovoValore(e.target.value)} placeholder="Aggiorna" /></label>
              <label className="campo">Alla data<input type="date" value={dataValore} onChange={(e) => setDataValore(e.target.value)} /></label>
            </div>
            {p.classe === 'startup' && (
              <div className="segmenti">
                {(Object.keys(STATI) as (keyof typeof STATI)[]).map((k) => <button type="button" key={k} aria-pressed={p.statoStartup === k} onClick={() => set({ statoStartup: k })}>{STATI[k]}</button>)}
              </div>
            )}
            {p.classe === 'investimenti' && <button type="button" className="interruttore" aria-pressed={p.svincolabile !== false} onClick={() => set({ svincolabile: p.svincolabile === false })}><span className="traccia" />Svincolabile (conta nella disponibilità)</button>}
            <label className="campo">Vincolata per (es. un figlio)<input value={p.vincolataPer ?? ''} onChange={(e) => set({ vincolataPer: e.target.value || undefined })} placeholder="Lascia vuoto se non è vincolata" /></label>
            <div className="due">
              <label className="campo">ISIN<input value={p.isin ?? ''} onChange={(e) => set({ isin: e.target.value.trim().toUpperCase() || undefined })} /></label>
              <label className="campo">Nome nel file<input value={p.rifImport ?? ''} onChange={(e) => set({ rifImport: e.target.value || undefined })} placeholder="Per i CSV" /></label>
            </div>
          </>
        )}
        <button type="button" className="interruttore" aria-pressed={!!p.chiusa} onClick={() => set({ chiusa: !p.chiusa, dataChiusura: p.chiusa ? undefined : oggiIso() })}><span className="traccia" />Chiusa (venduta, scaduta o rimborsata)</button>
        <label className="campo">Note<textarea value={p.note ?? ''} onChange={(e) => set({ note: e.target.value || undefined })} /></label>
        {(p.storico?.length ?? 0) > 1 && (
          <div className="scheda pad small" style={{ fontSize: 13 }}>
            <b>Valorizzazioni</b>
            {[...(p.storico ?? [])].reverse().slice(0, 8).map((x) => <div key={x.data} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{dataBreve(x.data)}</span><span className="num">{euro(x.valore, true)}</span></div>)}
          </div>
        )}
        <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      </main>
    </>
  );
}

// ---------- Aggiornamento dei valori da file ----------
export function AggiornaValori() {
  const s = useStato();
  const [file, setFile] = useState<FileValori | null>(null);
  const [proposte, setProposte] = useState<Proposta[]>([]);
  const [mancanti, setMancanti] = useState<string[]>([]);
  const [scelta, setScelta] = useState('');
  const oggi = oggiIso();

  async function apri(f: File) {
    try {
      const v = riconosciValori(await leggiTabella(f), f.name);
      if (!v) return toast('Formato non riconosciuto: serve la posizione titoli (con ISIN) o il CSV di un portafoglio');
      setFile(v);
      if (v.tipo === 'titoli') {
        const a = abbinaTitoli(v.righe, s.patrimonio, oggi);
        setProposte(a.proposte); setMancanti(a.mancanti.map((p) => p.id));
      } else {
        const n = v.nome.toLowerCase();
        const p = attive(s.patrimonio).find((x) => x.rifImport && x.rifImport.toLowerCase() === n) ?? attive(s.patrimonio).find((x) => n && x.nome.toLowerCase().includes(n));
        setScelta(p?.id ?? '');
      }
    } catch (e) { toast((e as Error).message || 'File non leggibile'); }
  }

  async function conferma() {
    if (!file) return;
    if (file.tipo === 'portafoglio') {
      const p = s.patrimonio.find((x) => x.id === scelta);
      if (!p) return toast('Scegli la posizione da aggiornare');
      await store.salvaPosizioni([{ ...conValore(p, file.valore, file.data, file.capitale), rifImport: p.rifImport ?? file.nome }]);
    } else {
      const agg = proposte.filter((x) => x.posizione).map((x) => conValore(x.posizione!, x.dopo, oggi));
      const nuove = proposte.filter((x) => x.nuova).map((x) => x.nuova!);
      const chiuse = s.patrimonio.filter((p) => mancanti.includes(p.id)).map((p) => ({ ...p, chiusa: true, dataChiusura: oggi }));
      await store.salvaPosizioni([...agg, ...nuove, ...chiuse]);
    }
    toast('Valori aggiornati');
    vai('patrimonio');
  }

  return (
    <>
      <Testata titolo="Aggiorna da file" indietro={() => vai('patrimonio')} />
      <main className="pagina">
        {!file ? (
          <>
            <p className="small muted" style={{ margin: 0 }}>Scegli la posizione titoli scaricata dalla banca (Excel con ISIN e valore di mercato) oppure il CSV dell'andamento di un portafoglio (data, controvalore, ammontare investito). Il capitale resta quello registrato; cambia solo l'andamento.</p>
            <label className="btn pieno largo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}>
              <Icona nome="piu" size={18} /> Scegli il file
              <input type="file" accept=".xls,.xlsx,.csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) apri(f); }} />
            </label>
          </>
        ) : file.tipo === 'portafoglio' ? (
          <>
            <div className="scheda pad" style={{ fontSize: 14, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <b>{file.nome}</b>
              <span>Al {dataBreve(file.data)}: valore {euroVisibile(file.valore, true)}, investito {euroVisibile(file.capitale, true)}</span>
              <span className={file.valore >= file.capitale ? 'ok-text' : 'bad-text'}>Andamento {file.valore >= file.capitale ? '+' : '−'}{euroVisibile(Math.abs(file.valore - file.capitale), true)}</span>
            </div>
            <label className="campo">Posizione da aggiornare
              <select value={scelta} onChange={(e) => setScelta(e.target.value)}>
                <option value="">Scegli…</option>
                {attive(s.patrimonio).filter((p) => p.classe !== 'debito').map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
            <button type="button" className="btn pieno largo" onClick={conferma}>Aggiorna</button>
          </>
        ) : (
          <>
            <div className="scheda">
              {proposte.map((x, i) => (
                <div key={i} className="riga">
                  <div className="corpo"><div className="titolo">{x.nome}</div><div className="sotto">{x.nuova ? 'Nuova posizione' : `prima ${x.prima !== undefined ? euro(x.prima) : '—'}`}{x.capitale !== undefined ? ` · capitale ${euro(x.capitale)}` : ''}</div></div>
                  <div className="importo num">{euro(x.dopo)}</div>
                </div>
              ))}
            </div>
            {mancanti.length > 0 && (
              <section className="sezione" style={{ gap: 6 }}>
                <h2>Non più nel file</h2>
                <p className="small muted" style={{ margin: 0 }}>Queste posizioni non compaiono più: se le hai vendute, lasciale selezionate e verranno chiuse.</p>
                <div className="scheda">{s.patrimonio.filter((p) => !p.chiusa && !p.eliminato && p.isin && (mancanti.includes(p.id) || false)).map((p) => (
                  <button type="button" key={p.id} className="riga" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }} onClick={() => setMancanti(mancanti.filter((x) => x !== p.id))}>
                    <div className="corpo"><div className="titolo">{p.nome}</div><div className="sotto">Tocca per tenerla aperta</div></div>
                  </button>
                ))}</div>
              </section>
            )}
            <button type="button" className="btn pieno largo" onClick={conferma}>Aggiorna {proposte.length} posizioni</button>
          </>
        )}
      </main>
    </>
  );
}

