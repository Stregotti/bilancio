import { useState, type ReactNode } from 'react';
import { store, nuovoId, useStato } from '../data/store';
import type { Budget, Conto, TipoConto } from '../data/types';
import { creditoFamiglia, euro, idBudget, macroDiSpesa, oggi, saldoConto } from '../data/calc';
import { COLORI_CONTO } from '../data/defaults';
import { datiEsempio } from '../data/esempio';
import { Icona, TestataChiara, toast, vai } from '../ui/comuni';
import { PaginaDrive } from './Drive';
import { EditorCategorie } from './Categorie';
import { DettaglioCopertura, useCopertura } from './Copertura';
import { Fragment } from 'react';
import type { Pacchetto } from '../data/store';

declare const __DATA_BUILD__: string;

const TIPI_CONTO: { v: TipoConto; t: string }[] = [
  { v: 'cc', t: 'Conto corrente' }, { v: 'carta', t: 'Carta di credito' }, { v: 'contanti', t: 'Contanti' },
  { v: 'deposito', t: 'Conto deposito' }, { v: 'temporaneo', t: 'Temporaneo (es. trasferte)' },
];

// "l'8", "l'11", "l'1" ma "il 17".
const ilGiorno = (g: number) => ([1, 8, 11].includes(g) ? `l'${g}` : `il ${g}`);

function Iniziali({ c }: { c: Conto }) {
  const sigla = c.nome.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return c.logoUrl
    ? <img src={c.logoUrl} alt="" width={32} height={32} style={{ borderRadius: 9, objectFit: 'contain', background: '#fff' }} />
    : <div style={{ width: 32, height: 32, borderRadius: 9, background: `${c.colore}22`, color: c.colore, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{sigla}</div>;
}

export function Altro({ sezione }: { sezione?: string }) {
  if (sezione === 'conti') return <Conti />;
  if (sezione === 'budget') return <BudgetEditor />;
  if (sezione === 'impostazioni') return <Impostazioni />;
  if (sezione === 'dati') return <Dati />;
  if (sezione === 'categorie') return <Sottopagina titolo="Categorie"><EditorCategorie /></Sottopagina>;
  if (sezione === 'drive') return <Sottopagina titolo="Google Drive"><PaginaDrive /></Sottopagina>;
  if (sezione === 'nota') return <Sottopagina titolo="Nota integrativa"><div className="scheda vuoto">Le note collegate a movimenti, conti e periodi arrivano nella fase 1b.</div></Sottopagina>;
  return <StatoPatrimoniale />;
}

function StatoPatrimoniale() {
  const s = useStato();
  const attivi = s.conti.filter((c) => c.attivo && c.nelPatrimonio);
  const gruppi = [
    { nome: 'Liquidità', conti: attivi.filter((c) => c.tipo !== 'carta') },
    { nome: 'Carte di credito', conti: attivi.filter((c) => c.tipo === 'carta') },
  ];
  const credito = creditoFamiglia(s.movimenti);
  const copertura = new Map(useCopertura().map((c) => [c.conto.id, c]));
  const totale = attivi.reduce((t, c) => t + saldoConto(c, s.movimenti), 0) + credito;
  const menu: [string, string, string][] = [
    ['Nota integrativa', 'Istruzioni, criteri, note collegate', 'altro/nota'],
    ['Conti e carte', 'Saldi di apertura, chiusure e addebiti delle carte', 'altro/conti'],
    ['Categorie', `${s.categorie.filter((c) => c.tipo === 'spesa' && c.attiva).length} voci di spesa, ${s.categorie.filter((c) => c.tipo === 'entrata' && c.attiva).length} di entrata`, 'altro/categorie'],
    ['Budget', `Anno ${new Date().getFullYear()} · per macro e sottocategoria`, 'altro/budget'],
    ['Impostazioni', `Periodo dal ${s.impostazioni.giornoInizioPeriodo} del mese · obiettivo risparmio`, 'altro/impostazioni'],
    ['Google Drive', s.drive.collegato ? 'Collegato · sincronizzazione automatica' : 'Non collegato: i dati sono solo su questo telefono', 'altro/drive'],
    ['Dati', 'Esporta, dati di esempio, azzera', 'altro/dati'],
  ];
  return (
    <>
      <TestataChiara titolo="Stato Patrimoniale">
        <div className="small muted" style={{ fontSize: 13 }}>Al {new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <div className="grande num">{euro(totale)}</div>
        <div className="small muted" style={{ fontSize: 13 }}>Liquidità netta · investimenti e immobili dalla fase 2</div>
      </TestataChiara>
      <main className="pagina">
        {attivi.length === 0 && <div className="scheda vuoto">Nessun conto. <button type="button" className="link" onClick={() => vai('altro/conti')}>Aggiungi il primo</button></div>}
        {gruppi.filter((g) => g.conti.length > 0).map((g) => {
          const tot = g.conti.reduce((t, c) => t + saldoConto(c, s.movimenti), 0);
          return (
            <section className="sezione" key={g.nome}>
              <div className="sezione-titolo"><h2>{g.nome}</h2><b className={`num ${tot < 0 ? 'bad-text' : ''}`}>{euro(tot)}</b></div>
              <div className="scheda">
                {g.conti.map((c) => {
                  const v = saldoConto(c, s.movimenti);
                  const det = c.tipo === 'carta' && c.giornoChiusura
                    ? `Chiusura ${c.giornoChiusura >= 31 ? 'a fine mese' : ilGiorno(c.giornoChiusura)} · addebito ${ilGiorno(c.giornoAddebito ?? 0)}${c.addebitoMeseSuccessivo ? ' del mese dopo' : ''}`
                    : TIPI_CONTO.find((t) => t.v === c.tipo)?.t;
                  const cop = copertura.get(c.id);
                  const rischio = !!cop && (cop.netto < 0 || !!cop.primoScoperto);
                  return (
                    <Fragment key={c.id}>
                      <div className="riga" style={cop ? { borderBottom: 0 } : undefined}>
                        <Iniziali c={c} />
                        <div className="corpo"><div className="titolo">{c.nome}</div><div className="sotto">{det}</div></div>
                        <div className={`importo num ${v < 0 || rischio ? 'bad-text' : ''}`}>{euro(v, true)}</div>
                      </div>
                      {cop && <DettaglioCopertura c={cop} />}
                    </Fragment>
                  );
                })}
              </div>
            </section>
          );
        })}
        {credito > 0.004 && (
          <section className="sezione">
            <div className="sezione-titolo"><h2>Rapporti con la Famiglia</h2><b className="num">{euro(credito, true)}</b></div>
            <div className="scheda">
              <button type="button" className="riga" onClick={() => vai('movimenti?comuni=1')} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }}>
                <div className="corpo"><div className="titolo">Credito verso Famiglia</div><div className="sotto">Spese comuni da regolare</div></div>
                <div className="importo num">{euro(credito, true)}</div>
              </button>
            </div>
          </section>
        )}
        <section className="sezione">
          <h2>Altro</h2>
          <div className="scheda">
            {menu.map(([t, d, r]) => (
              <button type="button" key={r} className="riga" onClick={() => vai(r)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                <div className="corpo"><div className="titolo">{t}</div><div className="sotto">{d}</div></div>
                <Icona nome="dx" size={16} />
              </button>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}

function Sottopagina({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={() => vai('altro')}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20 }}>{titolo}</h1>
      </header>
      <main className="pagina">{children}</main>
    </>
  );
}

// ---------- Conti ----------
function Conti() {
  const s = useStato();
  const [modifica, setModifica] = useState<Conto | null>(null);
  const nuovo = (): Conto => ({
    id: nuovoId(), nome: '', tipo: 'cc', saldoIniziale: 0, dataSaldoIniziale: oggi(), liquidita: true, nelPatrimonio: true, attivo: true,
    ordine: s.conti.length, colore: COLORI_CONTO[s.conti.length % COLORI_CONTO.length],
  });
  if (modifica) return <FormConto conto={modifica} chiudi={() => setModifica(null)} />;
  return (
    <Sottopagina titolo="Conti e carte">
      <div className="scheda">
        {s.conti.length === 0 && <div className="vuoto">Nessun conto ancora.</div>}
        {s.conti.map((c) => (
          <button type="button" key={c.id} className="riga" onClick={() => setModifica(c)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left', opacity: c.attivo ? 1 : 0.5 }}>
            <Iniziali c={c} />
            <div className="corpo"><div className="titolo">{c.nome}{c.attivo ? '' : ' (chiuso)'}</div><div className="sotto">{TIPI_CONTO.find((t) => t.v === c.tipo)?.t}</div></div>
            <div className="importo num">{euro(saldoConto(c, s.movimenti), true)}</div>
          </button>
        ))}
      </div>
      <button type="button" className="btn pieno largo" onClick={() => setModifica(nuovo())}>Aggiungi conto o carta</button>
    </Sottopagina>
  );
}

function FormConto({ conto, chiudi }: { conto: Conto; chiudi: () => void }) {
  const s = useStato();
  const [c, setC] = useState<Conto>(conto);
  const set = (p: Partial<Conto>) => setC({ ...c, ...p });
  const num = (v: string) => (v === '' ? undefined : Number(v));
  async function salva() {
    if (!c.nome.trim()) return toast('Dai un nome al conto');
    await store.salvaConto({ ...c, nome: c.nome.trim(), liquidita: c.tipo === 'carta' ? false : c.liquidita });
    toast('Conto salvato');
    chiudi();
  }
  return (
    <Sottopagina titolo={conto.nome ? `Modifica ${conto.nome}` : 'Nuovo conto'}>
      <label className="campo">Nome<input value={c.nome} onChange={(e) => set({ nome: e.target.value })} placeholder="Es. Conto principale, Carta di credito" /></label>
      <label className="campo">Tipo
        <select value={c.tipo} onChange={(e) => set({ tipo: e.target.value as TipoConto })}>
          {TIPI_CONTO.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
        </select>
      </label>
      <div className="due">
        <label className="campo">Saldo iniziale (€)<input type="number" inputMode="decimal" step="0.01" value={c.saldoIniziale} onChange={(e) => set({ saldoIniziale: Number(e.target.value) })} /></label>
        <label className="campo">Alla data<input type="date" value={c.dataSaldoIniziale} onChange={(e) => set({ dataSaldoIniziale: e.target.value })} /></label>
      </div>
      {c.tipo === 'carta' && (
        <>
          <label className="campo">Conto di addebito
            <select value={c.contoAddebitoId ?? ''} onChange={(e) => set({ contoAddebitoId: e.target.value || undefined })}>
              <option value="">Scegli</option>
              {s.conti.filter((x) => x.tipo !== 'carta' && x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </label>
          <div className="due">
            <label className="campo">Chiusura estratto (giorno)<input type="number" min={1} max={31} value={c.giornoChiusura ?? ''} onChange={(e) => set({ giornoChiusura: num(e.target.value) })} placeholder="31 = fine mese" /></label>
            <label className="campo">Addebito (giorno)<input type="number" min={1} max={31} value={c.giornoAddebito ?? ''} onChange={(e) => set({ giornoAddebito: num(e.target.value) })} /></label>
          </div>
          <button type="button" className="interruttore" aria-pressed={!!c.addebitoMeseSuccessivo} onClick={() => set({ addebitoMeseSuccessivo: !c.addebitoMeseSuccessivo })}><span className="traccia" />Addebito nel mese successivo alla chiusura</button>
        </>
      )}
      <label className="campo">Ultime 4 cifre di IBAN o carta (per le proposte da email)<input inputMode="numeric" maxLength={4} value={c.ultime4 ?? ''} onChange={(e) => set({ ultime4: e.target.value.replace(/\D/g, '') || undefined })} /></label>
      <label className="campo">Logo (indirizzo dell'immagine, facoltativo)<input type="url" value={c.logoUrl ?? ''} onChange={(e) => set({ logoUrl: e.target.value || undefined })} placeholder="https://…" /></label>
      <div className="due">
        {c.tipo !== 'carta' && <button type="button" className="interruttore" aria-pressed={c.liquidita} onClick={() => set({ liquidita: !c.liquidita })}><span className="traccia" />Nel Cash Flow</button>}
        <button type="button" className="interruttore" aria-pressed={c.nelPatrimonio} onClick={() => set({ nelPatrimonio: !c.nelPatrimonio })}><span className="traccia" />Nel patrimonio</button>
      </div>
      <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      {conto.nome && <button type="button" className="btn pericolo largo" onClick={async () => { await store.salvaConto({ ...c, attivo: !c.attivo }); toast(c.attivo ? 'Conto chiuso' : 'Conto riaperto'); chiudi(); }}>{c.attivo ? 'Chiudi conto (resta nello storico)' : 'Riapri conto'}</button>}
      <button type="button" className="btn bordo largo" onClick={chiudi}>Annulla</button>
    </Sottopagina>
  );
}

// ---------- Budget ----------
function BudgetEditor() {
  const s = useStato();
  const anno = new Date().getFullYear();
  const valore = (livello: 'macro' | 'sotto', chiave: string) => s.budget.find((b) => b.id === idBudget(anno, livello, chiave))?.mensile[0] ?? 0;
  const [bozza, setBozza] = useState<Record<string, string>>({});
  const leggi = (livello: 'macro' | 'sotto', chiave: string) => bozza[idBudget(anno, livello, chiave)] ?? (valore(livello, chiave) ? String(valore(livello, chiave)) : '');
  const scrivi = (livello: 'macro' | 'sotto', chiave: string, v: string) => setBozza({ ...bozza, [idBudget(anno, livello, chiave)]: v });
  async function salva() {
    const voci: Budget[] = Object.entries(bozza).map(([id, v]) => {
      const [, livello, chiave] = id.split('|');
      return { id, anno, livello: livello as 'macro' | 'sotto', chiave, mensile: Array(12).fill(Math.max(0, Number(v.replace(',', '.')) || 0)) };
    });
    await store.salvaBudget(voci);
    setBozza({});
    toast('Budget salvato');
  }
  return (
    <Sottopagina titolo={`Budget ${anno}`}>
      <p className="small muted" style={{ margin: 0, fontSize: 13 }}>Importi mensili. Se una macro-categoria è vuota, il suo budget è la somma delle sottocategorie. Il budget mese per mese (es. vacanze ad agosto) arriva in seguito.</p>
      {macroDiSpesa(s.categorie).map((m) => (
        <section className="scheda pad" key={m} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <b>{m}</b>
            <input inputMode="decimal" value={leggi('macro', m)} onChange={(e) => scrivi('macro', m, e.target.value)} placeholder="somma voci" aria-label={`Budget mensile ${m}`} style={{ width: 120, height: 40, border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px', textAlign: 'right' }} />
          </label>
          {s.categorie.filter((c) => c.tipo === 'spesa' && c.attiva && c.macro === m).map((c) => (
            <label key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 14, paddingLeft: 10 }}>
              <span>{c.nome}</span>
              <input inputMode="decimal" value={leggi('sotto', c.id)} onChange={(e) => scrivi('sotto', c.id, e.target.value)} aria-label={`Budget mensile ${c.nome}`} style={{ width: 100, height: 36, border: '1px solid var(--line)', borderRadius: 8, padding: '0 10px', textAlign: 'right' }} />
            </label>
          ))}
        </section>
      ))}
      <div style={{ position: 'sticky', bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}>
        <button type="button" className="btn pieno largo" disabled={Object.keys(bozza).length === 0} onClick={salva} style={{ opacity: Object.keys(bozza).length ? 1 : 0.5 }}>Salva budget</button>
      </div>
    </Sottopagina>
  );
}

// ---------- Impostazioni ----------
function Impostazioni() {
  const s = useStato();
  const imp = s.impostazioni;
  return (
    <Sottopagina titolo="Impostazioni">
      <label className="campo">Giorno di inizio periodo (accredito stipendio)
        <input type="number" min={1} max={31} value={imp.giornoInizioPeriodo} onChange={(e) => store.salvaImpostazioni({ giornoInizioPeriodo: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />
      </label>
      <p className="small muted" style={{ margin: 0 }}>Il Cash Flow usa sempre questo periodo. Il Conto Economico e il budget usano il mese solare, a meno di attivare l'opzione qui sotto.</p>
      <button type="button" className="interruttore" aria-pressed={imp.pmlUsaPeriodo} onClick={() => store.salvaImpostazioni({ pmlUsaPeriodo: !imp.pmlUsaPeriodo })}><span className="traccia" />Conto Economico per periodo stipendio</button>
      <label className="campo">Obiettivo di risparmio (% delle entrate)
        <input type="number" min={0} max={100} value={Math.round(imp.obiettivoRisparmio * 100)} onChange={(e) => store.salvaImpostazioni({ obiettivoRisparmio: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 })} />
      </label>
    </Sottopagina>
  );
}

// ---------- Dati ----------
function Dati() {
  const s = useStato();
  async function importa(f: File) {
    let p: Pacchetto;
    try { p = JSON.parse(await f.text()); } catch { return toast('File non leggibile'); }
    if (p.formato !== 'bilancio-avvio') return toast('Non è un file di avvio di Bilancio');
    const riepilogo = [
      p.conti?.length ? `${p.conti.length} conti e carte` : '',
      p.categorie?.length ? `${p.categorie.length} categorie (sostituiscono quelle attuali)` : '',
      p.budget?.length ? `${p.budget.length} voci di budget` : '',
      p.previsioni?.length ? `${p.previsioni.length} previsioni di Cash Flow` : '',
      p.movimenti?.length ? `${p.movimenti.length} movimenti` : '',
      p.impostazioni ? 'impostazioni' : '',
    ].filter(Boolean).join(', ');
    if (!confirm(`${p.descrizione ? p.descrizione + '\n\n' : ''}Importo: ${riepilogo}. Procedo?`)) return;
    await store.importaPacchetto(p);
    toast('File importato');
    vai('home');
  }

  function esporta() {
    const blob = new Blob([store.esporta()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bilancio-${oggi()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <Sottopagina titolo="Dati">
      <div className="scheda pad small" style={{ fontSize: 13 }}>
        {s.movimenti.filter((m) => !m.eliminato).length} movimenti, {s.conti.length} conti. {s.drive.collegato ? 'Salvati anche sul tuo Google Drive.' : 'Per ora solo su questo telefono: collega Google Drive per salvarli.'}
      </div>
      <label className="btn pieno largo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
        Importa file di avvio
        <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importa(f); }} />
      </label>
      <button type="button" className="btn bordo largo" onClick={esporta}>Esporta tutto (JSON)</button>
      <button type="button" className="btn bordo largo" disabled={!!s.drive.collegato} style={{ opacity: s.drive.collegato ? 0.5 : 1 }} onClick={async () => {
        if (s.movimenti.length && !confirm('Sostituire tutti i dati con quelli di esempio?')) return;
        await store.sostituisciTutto(datiEsempio()); toast('Dati di esempio caricati'); vai('home');
      }}>Carica dati di esempio (inventati)</button>
      {s.drive.collegato && <p className="small muted" style={{ margin: 0 }}>I dati di esempio non sono disponibili con Google Drive collegato, per non mescolarli ai tuoi.</p>}
      <button type="button" className="btn pericolo largo" onClick={async () => {
        if (!confirm(s.drive.collegato ? 'Cancellare i dati da questo telefono? Il foglio su Google Drive non viene toccato: alla prossima sincronizzazione i dati torneranno.' : 'Cancellare tutti i dati da questo telefono? L\'operazione non si può annullare.')) return;
        await store.sostituisciTutto({ movimenti: [], conti: [], categorie: s.categorie, budget: [], impostazioni: s.impostazioni }); toast('Dati cancellati'); vai('home');
      }}>Cancella tutti i dati</button>
      <p className="small muted" style={{ textAlign: 'center' }}>Versione dell'app: {__DATA_BUILD__} UTC</p>
    </Sottopagina>
  );
}
