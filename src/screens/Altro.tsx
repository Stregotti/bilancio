import { SpecchioSaldo } from './SpecchioSaldo';
import { useEffect, useState, type ReactNode } from 'react';
import { contabilitaAttiva } from '../data/store';
import { ImportaBanca } from './ImportaBanca';
import { ImpostaFamiglia, RegolaConti } from './Famiglia';
import { AggiornaValori, SchedaPosizione } from './Patrimonio';
import { ElencoNote, NoteCollegate, SchedaNota } from './Note';
import { impostaAvvioCifre, useAvvioCifre } from '../data/privacy';
import {
  attivaBiometria, biometriaDisponibile, disattivaBiometria, disattivaBlocco, impostaDopoMinuti, impostaPin, pinCorretto, useConfigBlocco,
} from '../sicurezza/blocco';
import { Tastierino } from './Blocco';
import { store, nuovoId, useStato } from '../data/store';
import type { Budget, Conto, TipoConto } from '../data/types';
import { creditoFamiglia, euro, idBudget, macroDiSpesa, oggi, saldoConto } from '../data/calc';
import { COLORI_CONTO } from '../data/defaults';
import { datiEsempio } from '../data/esempio';
import { INFO_PER_TITOLO, ISTRUZIONI } from '../data/istruzioni';
import { Istruzioni } from './Istruzioni';
import { useRotta, Icona, Info, TestataChiara, toast, vai } from '../ui/comuni';
import { PaginaDrive } from './Drive';
import { EditorCategorie } from './Categorie';
import { ElencoRicorrenti } from './Ricorrenti';
import { AllineaSaldo } from './AllineaSaldo';
import { immagineALogo } from '../ui/immagine';
import { layoutAnno, tuttiIDati } from '../export/layout';
import { consegnaFile, MIME_XLSX } from '../export/salva';
import { caricaSuDrive } from '../google/foglio';
import { tokenValido } from '../google/auth';
import { DettaglioCopertura, useCopertura } from './Copertura';
import { Fragment } from 'react';
import { notifica, previsioneSaldo } from '../data/avvisi';
import type { Pacchetto } from '../data/store';

declare const __DATA_BUILD__: string;

const TIPI_CONTO: { v: TipoConto; t: string }[] = [
  { v: 'cc', t: 'Conto corrente operativo' }, { v: 'carta', t: 'Carta di credito' }, { v: 'contanti', t: 'Contanti' },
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
  if (sezione === 'istruzioni') return <Istruzioni />;
  if (sezione === 'conti') return <Conti />;
  if (sezione === 'budget') return <BudgetEditor />;
  if (sezione === 'impostazioni') return <Impostazioni />;
  if (sezione === 'dati') return <Dati />;
  if (sezione === 'ricorrenti') return <Sottopagina titolo="Spese ricorrenti"><ElencoRicorrenti /></Sottopagina>;
  if (sezione === 'categorie') return <Sottopagina titolo="Categorie"><EditorCategorie /></Sottopagina>;
  if (sezione === 'drive') return <Sottopagina titolo="Google Drive"><PaginaDrive /></Sottopagina>;
  if (sezione === 'nota') return <Sottopagina titolo="Nota integrativa"><ElencoNote /></Sottopagina>;
  if (sezione === 'nota-scheda') return <SchedaNota />;
  if (sezione === 'importa') return <ImportaBanca />;
  if (sezione === 'famiglia') return <ImpostaFamiglia />;
  if (sezione === 'regola') return <RegolaConti />;
  if (sezione === 'posizione') return <SchedaPosizione />;
  if (sezione === 'valori') return <AggiornaValori />;
  return <MenuAltro />;
}

/** Saldi dei conti (tocca un conto per allinearne il saldo): scheda «Conti» del Patrimonio. */
export function StatoConti() {
  const s = useStato();
  const [allinea, setAllinea] = useState<string | null>(null);
  const attivi = s.conti.filter((c) => c.attivo && c.nelPatrimonio);
  const gruppi = [
    { nome: 'Liquidità', conti: attivi.filter((c) => c.tipo !== 'carta' && !c.membro) },
    { nome: 'Carte di credito', conti: attivi.filter((c) => c.tipo === 'carta') },
    { nome: 'Spese anticipate dai componenti', conti: attivi.filter((c) => c.membro) },
  ].filter((g) => g.conti.length > 0);
  const credito = creditoFamiglia(s.movimenti);
  const copertura = new Map(useCopertura().map((c) => [c.conto.id, c]));
  const totale = attivi.reduce((t, c) => t + saldoConto(c, s.movimenti), 0) + credito;
  return (
    <>
      <section className="scheda pad">
        <div className="small muted" style={{ fontSize: 13 }}>Liquidità netta al {new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <div className="num" style={{ fontFamily: "'Space Grotesk', Inter, sans-serif", fontSize: 30, fontWeight: 700 }}>{euro(totale)}</div>
        <div className="small muted">Tocca un conto per vederne i movimenti (e allinearne il saldo)</div>
      </section>
      <SpecchioSaldo />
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
                    : c.membro ? "Debito della Famiglia verso il componente" : TIPI_CONTO.find((t) => t.v === c.tipo)?.t;
                  const cop = copertura.get(c.id);
                  const rischio = !!cop && (cop.netto < 0 || !!cop.primoScoperto);
                  return (
                    <Fragment key={c.id}>
                      <button type="button" className="riga" onClick={() => vai(`movimenti?conto=${c.id}`)}
                        style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', borderBottom: cop || allinea === c.id ? 0 : '1px solid var(--line-soft)' }}>
                        <Iniziali c={c} />
                        <div className="corpo"><div className="titolo">{c.nome}</div><div className="sotto">{det}</div></div>
                        <div className={`importo num ${v < 0 || rischio ? 'bad-text' : ''}`}>{euro(v, true)}</div>
                      </button>
                      {allinea === c.id && <AllineaSaldo conto={c} chiudi={() => setAllinea(null)} />}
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
    </>
  );
}

function MenuAltro() {
  const s = useStato();
  const menu: [string, string, string][] = [
    ['Istruzioni', "Come funziona l'app, per ambito d'uso", 'altro/istruzioni'],
    ['Importa dalla banca', 'Movimenti da file Excel o CSV della banca', 'altro/importa'],
    ['Nota integrativa', 'Istruzioni, criteri, note collegate', 'altro/nota'],
    ['Definizione budget', 'Per macro e sottocategoria, anche mese per mese', 'altro/budget'],
    ['Regola i conti', 'Spese comuni anticipate: rimborso o contributo', 'altro/regola'],
    ['Famiglia', s.impostazioni.membri?.length ? `Componenti: ${s.impostazioni.membri.map((m) => m.nome).join(' e ')}` : 'Imposta la contabilità di Famiglia', 'altro/famiglia'],
    ['Conti e carte', 'Saldi di apertura, chiusure e addebiti delle carte', 'altro/conti'],
    ['Spese ricorrenti', s.ricorrenti.filter((r) => r.attiva).length ? `${s.ricorrenti.filter((r) => r.attiva).length} attive` : 'Mutuo, abbonamenti, asilo…', 'altro/ricorrenti'],
    ['Categorie', `${s.categorie.filter((c) => c.tipo === 'spesa' && c.attiva).length} voci di spesa, ${s.categorie.filter((c) => c.tipo === 'entrata' && c.attiva).length} di entrata`, 'altro/categorie'],
    ['Impostazioni, privacy e PIN', `Periodo dal ${s.impostazioni.giornoInizioPeriodo} del mese · obiettivo risparmio · cifre nascoste · blocco`, 'altro/impostazioni'],
    ['Google Drive', s.drive.collegato ? 'Collegato · sincronizzazione automatica' : 'Non collegato: i dati sono solo su questo telefono', 'altro/drive'],
    ['Dati', 'Esporta in Excel, dati di esempio, azzera', 'altro/dati'],
  ];
  const [cerca, setCerca] = useState('');
  const q = normCerca(cerca);
  // Ricerca in tempo reale: voci del menu, singole impostazioni e schede delle istruzioni.
  const voci = q ? menu.filter(([t, d]) => normCerca(`${t} ${d}`).includes(q)) : menu;
  const impostazioni = q ? IMPOSTAZIONI_CERCABILI.filter(([t, , parole]) => normCerca(`${t} ${parole}`).includes(q)) : [];
  const schede = q ? ISTRUZIONI.flatMap((c) => c.schede.map((sc) => ({ c, sc }))).filter(({ c, sc }) => normCerca(`${c.titolo} ${sc.titolo} ${sc.righe.join(' ')}`).includes(q)).slice(0, 8) : [];
  const riga = (chiave: string, t: string, d: string, r: string) => (
    <button type="button" key={chiave} className="riga" onClick={() => vai(r)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
      <div className="corpo"><div className="titolo">{t}</div><div className="sotto">{d}</div></div>
      <Icona nome="dx" size={16} />
    </button>
  );
  return (
    <>
      <TestataChiara titolo="Altro">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px', height: 44, background: 'var(--surface)' }}>
          <Icona nome="cerca" size={18} />
          <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca impostazioni e istruzioni" aria-label="Cerca in Altro" style={{ border: 0, outline: 0, flex: 1, fontSize: 15, background: 'transparent' }} />
        </label>
      </TestataChiara>
      <main className="pagina">
        {q && !voci.length && !impostazioni.length && !schede.length && <div className="scheda vuoto">Nessun risultato per «{cerca.trim()}».</div>}
        {impostazioni.length > 0 && (
          <section className="sezione">
            <div className="sezione-titolo"><h2>Impostazioni</h2></div>
            <div className="scheda">{impostazioni.map(([t, d, , r]) => riga(t, t, d, r))}</div>
          </section>
        )}
        {voci.length > 0 && <section className="sezione">
          {q && <div className="sezione-titolo"><h2>Sezioni</h2></div>}
          <div className="scheda">
            {voci.map(([t, d, r]) => (
              <button type="button" key={r} className="riga" onClick={() => vai(r)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                <div className="corpo"><div className="titolo">{t}</div><div className="sotto">{d}</div></div>
                <Icona nome="dx" size={16} />
              </button>
            ))}
          </div>
        </section>}
        {schede.length > 0 && (
          <section className="sezione">
            <div className="sezione-titolo"><h2>Istruzioni</h2></div>
            <div className="scheda">{schede.map(({ c, sc }) => riga(`${c.id}/${sc.id}`, sc.titolo, c.titolo, `altro/istruzioni?c=${c.id}&s=${sc.id}`))}</div>
          </section>
        )}
      </main>
    </>
  );
}

const normCerca = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// Singole impostazioni da trovare con la ricerca: [titolo, dove si trova, parole chiave, rotta].
const IMPOSTAZIONI_CERCABILI: [string, string, string, string][] = [
  ['Giorno di inizio periodo', 'Impostazioni · accredito dello stipendio', 'stipendio periodo mese giorno inizio', 'altro/impostazioni'],
  ['Conto Economico per periodo stipendio', 'Impostazioni', 'mese solare periodo bilancio', 'altro/impostazioni'],
  ['Obiettivo di risparmio', 'Impostazioni', 'risparmio percentuale entrate', 'altro/impostazioni'],
  ['Notifiche sul telefono', 'Impostazioni · ntfy, saldo sotto soglia, budget', 'notifica avviso ntfy telefono soglia saldo budget prova', 'altro/impostazioni'],
  ['Cifre nascoste', 'Impostazioni · privacy', 'privacy nascondi importi cifre', 'altro/impostazioni'],
  ['PIN e blocco', 'Impostazioni · accesso', 'pin blocco codice face id accesso sicurezza', 'altro/impostazioni'],
  ['Quote e soglia di conguaglio', 'Famiglia · saldo tra voi', 'quota 50 ripartizione soglia conguaglio sbilancio tricount', 'altro/famiglia'],
  ['Condividi la Famiglia', 'Famiglia · con il coniuge', 'condividi moglie marito componente unisci foglio', 'altro/famiglia'],
  ['Saldo iniziale dei conti', 'Conti e carte', 'saldo apertura iniziale data conto', 'altro/conti'],
  ['Chiusura e addebito delle carte', 'Conti e carte', 'carta credito chiusura addebito giorno estratto', 'altro/conti'],
  ['Nuovo conto o carta', 'Conti e carte', 'aggiungi conto carta banca', 'altro/conti'],
  ['Budget per categoria', 'Definizione budget', 'budget categoria mese anno', 'altro/budget'],
  ['Categorie e voci di cash flow', 'Categorie', 'categoria sottocategoria macro voce cash flow capitalizzata', 'altro/categorie'],
  ['Esporta in Excel', 'Dati', 'excel esporta scarica xlsx', 'altro/dati'],
  ['Importa file di avvio', 'Dati', 'importa json avvio ripristina', 'altro/dati'],
  ['Collega Google Drive', 'Google Drive', 'drive google sincronizza foglio collegamento', 'altro/drive'],
  ['Spese dalle email', 'Proposte', 'email proposte script bollette amazon paypal', 'proposte'],
];

function Sottopagina({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={() => vai('altro')}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>{titolo}</h1>
        <Info a={INFO_PER_TITOLO[titolo] ?? (titolo.startsWith('Modifica') || titolo === 'Nuovo conto' ? 'altro/conti' : undefined)} />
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
            <div className="corpo"><div className="titolo">{c.nome}{c.attivo ? '' : ' (chiuso)'}</div><div className="sotto">{c.membro ? "Spese anticipate" : TIPI_CONTO.find((t) => t.v === c.tipo)?.t}</div></div>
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
            <div className="small muted" style={{ display: 'flex', alignItems: 'center', gridColumn: '1 / -1' }}>Carta di credito<Info a="altro/conti" piccola etichetta="Istruzioni: chiusura e addebito carte" /></div>
            <label className="campo">Chiusura estratto (giorno)<input type="number" min={1} max={31} value={c.giornoChiusura ?? ''} onChange={(e) => set({ giornoChiusura: num(e.target.value) })} placeholder="31 = fine mese" /></label>
            <label className="campo">Addebito (giorno)<input type="number" min={1} max={31} value={c.giornoAddebito ?? ''} onChange={(e) => set({ giornoAddebito: num(e.target.value) })} /></label>
          </div>
          <button type="button" className="interruttore" aria-pressed={!!c.addebitoMeseSuccessivo} onClick={() => set({ addebitoMeseSuccessivo: !c.addebitoMeseSuccessivo })}><span className="traccia" />Addebito nel mese successivo alla chiusura</button>
        </>
      )}
      <label className="campo">Ultime 4 cifre di IBAN o carta (per le proposte da email)<input inputMode="numeric" maxLength={4} value={c.ultime4 ?? ''} onChange={(e) => set({ ultime4: e.target.value.replace(/\D/g, '') || undefined })} /></label>
      <div className="campo">Logo (facoltativo)
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, border: '1px solid var(--line)', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flex: '0 0 auto' }}>
            {c.logoUrl ? <img src={c.logoUrl} alt="Logo attuale" style={{ maxWidth: 44, maxHeight: 44, objectFit: 'contain' }} /> : <span className="small muted">—</span>}
          </div>
          <label className="btn" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            {c.logoUrl ? 'Cambia immagine' : 'Scegli immagine dal telefono'}
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              try { set({ logoUrl: await immagineALogo(f) }); toast('Logo pronto: tocca Salva'); } catch (err) { toast((err as Error).message); }
            }} />
          </label>
          {c.logoUrl && <button type="button" className="icona-btn" aria-label="Togli logo" onClick={() => set({ logoUrl: undefined })} style={{ color: 'var(--bad-text)' }}><Icona nome="cestino" size={20} /></button>}
        </div>
        <span className="small muted" style={{ fontWeight: 400 }}>Va bene anche uno screenshot: i bordi vuoti vengono tolti da soli.</span>
        <details style={{ fontWeight: 400 }}>
          <summary className="small" style={{ cursor: 'pointer', padding: '6px 0' }}>Oppure incolla l'indirizzo di un'immagine</summary>
          <input type="url" value={c.logoUrl?.startsWith('data:') ? '' : c.logoUrl ?? ''} onChange={(e) => set({ logoUrl: e.target.value || undefined })} placeholder="https://…" style={{ width: '100%' }} />
        </details>
      </div>
      <div className="due">
        {c.tipo !== 'carta' && <button type="button" className="interruttore" aria-pressed={c.liquidita} onClick={() => set({ liquidita: !c.liquidita })}><span className="traccia" />Nel Cash Flow</button>}
        <button type="button" className="interruttore" aria-pressed={c.nelPatrimonio} onClick={() => set({ nelPatrimonio: !c.nelPatrimonio })}><span className="traccia" />Nel patrimonio</button>
      </div>
      <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      {conto.nome && <button type="button" className="btn pericolo largo" onClick={async () => { await store.salvaConto({ ...c, attivo: !c.attivo }); toast(c.attivo ? 'Conto chiuso' : 'Conto riaperto'); chiudi(); }}>{c.attivo ? 'Chiudi conto (resta nello storico)' : 'Riapri conto'}</button>}
      <button type="button" className="btn bordo largo" onClick={chiudi}>Annulla</button>
      {s.conti.some((x) => x.id === conto.id) && <NoteCollegate collegamento="conto" a={conto.id} />}
    </Sottopagina>
  );
}

// ---------- Budget ----------
const MESI_B = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
function BudgetEditor() {
  const s = useStato();
  const { parametri } = useRotta();
  const annoRichiesto = Number(parametri.get('anno')) || new Date().getFullYear();
  const voceRichiesta = parametri.get('voce'); // 'macro|Casa' oppure 'sotto|<id categoria>'
  const [anno, setAnno] = useState(annoRichiesto);
  const [bozza, setBozza] = useState<Record<string, number[]>>({});
  const [aperta, setAperta] = useState<string | null>(voceRichiesta ? `${annoRichiesto}|${voceRichiesta}` : null);
  useEffect(() => {
    if (voceRichiesta) setTimeout(() => document.getElementById(`bud-${annoRichiesto}|${voceRichiesta}`)?.scrollIntoView({ block: 'center' }), 60);
  }, [voceRichiesta, annoRichiesto]);
  const salvato = (id: string) => s.budget.find((b) => b.id === id)?.mensile ?? Array(12).fill(0);
  const mesi = (id: string) => bozza[id] ?? salvato(id);
  const num = (t: string) => Math.max(0, Math.round((Number(t.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100);
  const uguali = (v: number[]) => v.every((x) => x === v[0]);
  const imposta = (id: string, v: number[]) => setBozza({ ...bozza, [id]: v });

  async function salva() {
    const finale = { ...bozza };
    // Una macro con budget proprio più basso della somma delle sue voci viene alzata alla somma, mese per mese.
    const alzate: string[] = [];
    const anni = [...new Set(Object.keys(finale).map((id) => Number(id.split('|')[0])))];
    for (const a of anni) for (const m of macroDiSpesa(s.categorie)) {
      const idM = idBudget(a, 'macro', m);
      const proprio = finale[idM] ?? s.budget.find((b) => b.id === idM)?.mensile;
      if (!proprio || !proprio.some((v) => v > 0)) continue;
      const voci = Array(12).fill(0);
      for (const c of s.categorie.filter((x) => x.tipo === 'spesa' && x.macro === m)) {
        const v = finale[idBudget(a, 'sotto', c.id)] ?? s.budget.find((b) => b.id === idBudget(a, 'sotto', c.id))?.mensile;
        v?.forEach((x, i) => { voci[i] += x ?? 0; });
      }
      if (voci.some((x, i) => x > (proprio[i] ?? 0) + 0.005)) {
        finale[idM] = proprio.map((x, i) => Math.max(x ?? 0, Math.round(voci[i] * 100) / 100));
        alzate.push(m);
      }
    }
    const voci: Budget[] = Object.entries(finale).map(([id, mensile]) => {
      const [a, livello, chiave] = id.split('|');
      return { id, anno: Number(a), livello: livello as 'macro' | 'sotto', chiave, mensile };
    });
    await store.salvaBudget(voci);
    setBozza({});
    toast(alzate.length ? `Budget salvato · ${alzate.join(', ')} alzat${alzate.length === 1 ? 'a' : 'e'} alla somma delle voci` : 'Budget salvato');
  }

  const riga = (livello: 'macro' | 'sotto', chiave: string, nome: string) => {
    const id = idBudget(anno, livello, chiave);
    const v = mesi(id);
    const variabile = !uguali(v);
    return (
      <div key={id} id={`bud-${id}`} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: livello === 'sotto' ? 10 : 0, scrollMarginTop: 80, ...(voceRichiesta && id === `${annoRichiesto}|${voceRichiesta}` ? { background: 'var(--accent-soft)', borderRadius: 8, padding: 6 } : {}) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: livello === 'macro' ? 15 : 14 }}>
          <span style={{ flex: 1, fontWeight: livello === 'macro' ? 700 : 400 }}>{nome}</span>
          {variabile ? (
            <span className="small muted num" style={{ width: 110, textAlign: 'right' }}>{euro(v.reduce((t, x) => t + x, 0))}/anno</span>
          ) : (
            <input inputMode="decimal" value={v[0] ? String(v[0]).replace('.', ',') : ''} placeholder={livello === 'macro' ? 'somma voci' : ''}
              onChange={(e) => imposta(id, Array(12).fill(num(e.target.value)))} aria-label={`Budget mensile ${nome}`}
              style={{ width: 110, height: 38, border: '1px solid var(--line)', borderRadius: 8, padding: '0 10px', textAlign: 'right' }} />
          )}
          <button type="button" className="link" style={{ minWidth: 56, minHeight: 36 }} onClick={() => setAperta(aperta === id ? null : id)} aria-expanded={aperta === id}>{aperta === id ? 'chiudi' : 'mesi'}</button>
        </div>
        {aperta === id && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6, background: 'var(--bg)', borderRadius: 10, padding: 8 }}>
            {MESI_B.map((m, i) => (
              <label key={m} className="small muted" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{m}
                <input inputMode="decimal" value={v[i] ? String(v[i]).replace('.', ',') : ''} aria-label={`${nome} ${m}`}
                  onChange={(e) => { const n = [...v]; n[i] = num(e.target.value); imposta(id, n); }}
                  style={{ height: 34, border: '1px solid var(--line)', borderRadius: 8, padding: '0 6px', textAlign: 'right', fontSize: 14 }} />
              </label>
            ))}
            <button type="button" className="link" style={{ gridColumn: '1 / -1', justifySelf: 'start', minHeight: 32 }} onClick={() => imposta(id, Array(12).fill(v[0]))}>Uguale per tutti i mesi (come gennaio)</button>
          </div>
        )}
      </div>
    );
  };

  return (
    <Sottopagina titolo="Budget">
      <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
        <button type="button" className="icona-btn" aria-label="Anno precedente" onClick={() => setAnno(anno - 1)}><Icona nome="sx" size={18} /></button>
        <b>{anno}</b>
        <button type="button" className="icona-btn" aria-label="Anno successivo" onClick={() => setAnno(anno + 1)}><Icona nome="dx" size={18} /></button>
      </div>
      {!s.budget.some((b) => b.anno === anno) && s.budget.some((b) => b.anno === anno - 1) && (
        <button type="button" className="btn pieno largo" onClick={async () => {
          await store.salvaBudget(s.budget.filter((b) => b.anno === anno - 1).map((b) => ({ ...b, anno, id: idBudget(anno, b.livello, b.chiave) })));
          toast(`Budget ${anno - 1} copiato sul ${anno}`);
        }}>Parti dal budget {anno - 1}</button>
      )}
      <p className="small muted" style={{ margin: 0, fontSize: 13 }}>Importi mensili. "mesi" permette importi diversi mese per mese (es. vacanze ad agosto). Una macro-categoria vuota vale la somma delle sue voci; se è più alta, la differenza copre le voci senza budget (o fa da cuscinetto); se è più bassa, al salvataggio sale alla somma.</p>
      {macroDiSpesa(s.categorie).map((m) => {
        const somma = (id: string) => mesi(id).reduce((t, x) => t + x, 0) / 12;
        const proprio = somma(idBudget(anno, 'macro', m));
        const voci = s.categorie.filter((c) => c.tipo === 'spesa' && c.macro === m).reduce((t, c) => t + somma(idBudget(anno, 'sotto', c.id)), 0);
        return (
        <section className="scheda pad" key={m} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {riga('macro', m, m)}
          {voci > 0 && (
            <div className="small muted num" style={{ marginTop: -6 }}>
              Voci: {euro(voci)}/mese{proprio > voci + 0.5 ? ` · ${euro(proprio - voci)} per le altre voci e il cuscinetto` : proprio > 0 && proprio < voci - 0.5 ? ' · al salvataggio la categoria sale alla somma' : ''}
            </div>
          )}
          {s.categorie.filter((c) => c.tipo === 'spesa' && c.attiva && c.macro === m).map((c) => riga('sotto', c.id, c.nome))}
        </section>
        );
      })}
      {Object.keys(bozza).length > 0 && (
        <div style={{ position: 'sticky', bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}>
          <button type="button" className="btn pieno largo" onClick={salva}>Salva budget</button>
        </div>
      )}
    </Sottopagina>
  );
}

// ---------- Impostazioni ----------
function Impostazioni() {
  const s = useStato();
  const imp = s.impostazioni;
  return (
    <Sottopagina titolo="Impostazioni">
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: -12 }}><Info a="altro/impostazioni" piccola etichetta="Istruzioni: giorno di inizio periodo" /></div>
      <label className="campo">Giorno di inizio periodo (accredito stipendio)
        <input type="number" min={1} max={31} value={imp.giornoInizioPeriodo} onChange={(e) => store.salvaImpostazioni({ giornoInizioPeriodo: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />
      </label>
      <p className="small muted" style={{ margin: 0 }}>Il Cash Flow usa sempre questo periodo. Il Conto Economico e il budget usano il mese solare, a meno di attivare l'opzione qui sotto.</p>
      <button type="button" className="interruttore" aria-pressed={imp.pmlUsaPeriodo} onClick={() => store.salvaImpostazioni({ pmlUsaPeriodo: !imp.pmlUsaPeriodo })}><span className="traccia" />Conto Economico per periodo stipendio</button>
      <label className="campo">Obiettivo di risparmio (% delle entrate)
        <input type="number" min={0} max={100} value={Math.round(imp.obiettivoRisparmio * 100)} onChange={(e) => store.salvaImpostazioni({ obiettivoRisparmio: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 })} />
      </label>
      {contabilitaAttiva() === 'personale' && <Notifiche />}
      <Privacy />
      <Accesso />
    </Sottopagina>
  );
}

// ---------- Notifiche sul telefono (ntfy) ----------
function Notifiche() {
  const s = useStato();
  const imp = s.impostazioni;
  const [topic, setTopic] = useState(imp.ntfyTopic ?? '');
  const [soglia, setSoglia] = useState(String(imp.avvisoSaldo?.soglia ?? 500));
  const conti = s.conti.filter((c) => c.attivo && c.tipo !== 'carta' && c.tipo !== 'temporaneo');
  const prev = imp.avvisoSaldo?.contoId ? previsioneSaldo(imp.avvisoSaldo.contoId) : null;
  const salvaSoglia = (contoId: string | undefined, v = soglia) => store.salvaImpostazioni({ avvisoSaldo: contoId ? { contoId, soglia: Math.max(0, Number(v.replace(/\./g, '').replace(',', '.')) || 0) } : undefined });
  return (
    <div className="sezione" style={{ gap: 10 }}>
      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center' }}>Notifiche sul telefono<Info a="altro/notifiche" piccola /></b>
      <label className="campo">Argomento ntfy (lo stesso dello script delle email)
        <input value={topic} onChange={(e) => setTopic(e.target.value.trim())} onBlur={() => store.salvaImpostazioni({ ntfyTopic: topic || undefined })} placeholder="es. bilancio-…" autoCapitalize="off" autoCorrect="off" />
      </label>
      <div className="due">
        <label className="campo">Avvisa se prima dello stipendio
          <select value={imp.avvisoSaldo?.contoId ?? ''} onChange={(e) => salvaSoglia(e.target.value || undefined)}>
            <option value="">nessun conto</option>
            {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="campo">scende sotto (€)
          <input inputMode="decimal" value={soglia} onChange={(e) => setSoglia(e.target.value)} onBlur={() => salvaSoglia(imp.avvisoSaldo?.contoId)} disabled={!imp.avvisoSaldo?.contoId} />
        </label>
      </div>
      {prev && <div className="small muted">Oggi {euro(prev.saldo, true)}; punto più basso previsto prima dello stipendio ({prev.stipendio.split('-').reverse().slice(0, 2).join('/')}): <b>{euro(prev.minimo, true)}</b>.</div>}
      <button type="button" className="interruttore" aria-pressed={imp.avvisoBudget !== false} onClick={() => store.salvaImpostazioni({ avvisoBudget: imp.avvisoBudget === false })}><span className="traccia" />Avvisa quando una spesa supera il budget</button>
      <button type="button" className="btn bordo" onClick={async () => {
        if (!topic) return toast('Scrivi prima l\'argomento ntfy');
        toast('Invio della notifica di prova…');
        store.salvaImpostazioni({ ntfyTopic: topic }).catch(() => {});
        const ok = await notifica('Bilancio: prova', 'Le notifiche dall\'app funzionano.', '', topic);
        toast(ok ? 'Inviata: deve arrivare sul telefono entro pochi secondi' : 'Invio non riuscito: controlla la connessione');
      }}>Manda una notifica di prova</button>
    </div>
  );
}

// ---------- Privacy e accesso (valgono solo per questo dispositivo) ----------
function Privacy() {
  const avvio = useAvvioCifre();
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2>Privacy</h2>
      <span className="small muted">All'apertura dell'app le cifre sono</span>
      <div className="segmenti">
        <button type="button" aria-pressed={avvio === 'ultima'} onClick={() => impostaAvvioCifre('ultima')}>Ultima scelta</button>
        <button type="button" aria-pressed={avvio === 'visibili'} onClick={() => impostaAvvioCifre('visibili')}>Visibili</button>
        <button type="button" aria-pressed={avvio === 'nascoste'} onClick={() => impostaAvvioCifre('nascoste')}>Nascoste</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>L'occhio in Home (e nella schermata del PIN) le mostra o nasconde al volo.</p>
    </section>
  );
}

type PassoPin = null | 'scegli' | 'conferma' | 'cambia' | 'disattiva';
function Accesso() {
  const config = useConfigBlocco();
  const [passo, setPasso] = useState<PassoPin>(null);
  const [lunghezza, setLunghezza] = useState(6);
  const [primo, setPrimo] = useState('');
  const [errore, setErrore] = useState(0);
  const [bio, setBio] = useState(false);
  useEffect(() => { biometriaDisponibile().then(setBio); }, []);

  const tastierino = (titolo: string, n: number, f: (pin: string) => void) => (
    <div className="scheda" style={{ padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <b>{titolo}</b>
      <Tastierino key={titolo} lunghezza={n} errore={errore} onCompleto={f} />
      <button type="button" className="link-btn" onClick={() => { setPasso(null); setErrore(0); }}>Annulla</button>
    </div>
  );
  const sbagliato = () => { setErrore((e) => e + 1); toast('PIN errato'); };

  let corpo;
  if (passo === 'scegli') corpo = (
    <>
      <div className="segmenti">
        {[4, 6].map((n) => <button type="button" key={n} aria-pressed={lunghezza === n} onClick={() => setLunghezza(n)}>{n} cifre</button>)}
      </div>
      {tastierino(`Scegli un PIN di ${lunghezza} cifre`, lunghezza, (pin) => { setPrimo(pin); setPasso('conferma'); })}
    </>
  );
  else if (passo === 'conferma') corpo = tastierino('Ripeti il PIN', lunghezza, async (pin) => {
    if (pin !== primo) { toast('I due PIN non coincidono'); setPasso('scegli'); return; }
    await impostaPin(pin); setPasso(null); toast('Blocco attivato');
  });
  else if (passo === 'cambia' && config) corpo = tastierino('PIN attuale', config.lunghezza, async (pin) => {
    if (await pinCorretto(pin)) setPasso('scegli'); else sbagliato();
  });
  else if (passo === 'disattiva' && config) corpo = tastierino('PIN attuale', config.lunghezza, async (pin) => {
    if (await pinCorretto(pin)) { disattivaBlocco(); setPasso(null); toast('Blocco disattivato'); } else sbagliato();
  });
  else if (!config) corpo = (
    <button type="button" className="btn pieno largo" onClick={() => setPasso('scegli')}>Attiva il blocco con PIN</button>
  );
  else corpo = (
    <>
      {bio ? (
        <button type="button" className="interruttore" aria-pressed={!!config.credenziale} onClick={async () => {
          if (config.credenziale) { disattivaBiometria(); return; }
          try { if (await attivaBiometria()) toast('Impronta / Face ID attivati'); }
          catch { toast('Impronta / Face ID non attivati'); }
        }}><span className="traccia" />Sblocco con impronta o Face ID</button>
      ) : <p className="small muted" style={{ margin: 0 }}>Su questo dispositivo lo sblocco biometrico non è disponibile: si usa il PIN.</p>}
      <span className="small muted">Blocca di nuovo dopo</span>
      <div className="segmenti">
        {[[0, 'Subito'], [1, '1 min'], [5, '5 min'], [15, '15 min']].map(([m, t]) => (
          <button type="button" key={m} aria-pressed={config.dopoMinuti === m} onClick={() => impostaDopoMinuti(m as number)}>{t}</button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Tempo passato con l'app chiusa o in secondo piano.</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setPasso('cambia')}>Cambia PIN</button>
        <button type="button" className="btn pericolo" style={{ flex: 1 }} onClick={() => setPasso('disattiva')}>Disattiva blocco</button>
      </div>
    </>
  );

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2>Accesso all'app</h2>
      {!passo && <p className="small muted" style={{ margin: 0 }}>{config ? `Blocco attivo con PIN di ${config.lunghezza} cifre.` : "Chiede un PIN (e, se vuoi, impronta o Face ID) per aprire l'app su questo telefono."}</p>}
      {corpo}
    </section>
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
      p.categorieAggiuntive?.length ? `${p.categorieAggiuntive.length} categorie storiche` : '',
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
      <button type="button" className="btn pieno largo" onClick={() => vai('altro/importa')}>Importa movimenti dalla banca</button>
      <EsportaExcel />
      <h2 style={{ marginTop: 8 }}>Altri strumenti</h2>
      <label className="btn bordo largo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
        Importa file di avvio
        <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importa(f); }} />
      </label>
      <button type="button" className="btn bordo largo" onClick={esporta}>Esporta tutto (JSON, per backup tecnico)</button>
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

// ---------- Export Excel ----------
function EsportaExcel() {
  const s = useStato();
  const anni = [...new Set(s.movimenti.filter((m) => !m.eliminato).map((m) => Number(m.data.slice(0, 4))))].sort((a, b) => b - a);
  const [anno, setAnno] = useState(anni[0] ?? new Date().getFullYear());
  const [lavoro, setLavoro] = useState('');
  const contab = contabilitaAttiva();
  const nomeLayout = `Bilancio_${contab}_${anno}.xlsx`;
  const nomeDati = `Bilancio_dati${contab === 'famiglia' ? '_famiglia' : ''}_${oggi()}.xlsx`;

  async function esegui(cosa: 'layout' | 'dati', dove: 'telefono' | 'drive') {
    setLavoro(`${cosa}-${dove}`);
    try {
      await new Promise((r) => setTimeout(r, 30)); // lascia aggiornare lo schermo
      const dati = cosa === 'layout' ? await layoutAnno(s, anno) : await tuttiIDati(s);
      const nome = cosa === 'layout' ? nomeLayout : nomeDati;
      if (dove === 'telefono') await consegnaFile(nome, dati);
      else { await caricaSuDrive(nome, dati, MIME_XLSX); toast('Salvato in Drive → Bilancio → Export'); }
    } catch (e) {
      toast((e as Error).message);
    } finally { setLavoro(''); }
  }
  const drive = !!s.drive.collegato && !!tokenValido();
  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b>Esporta in Excel</b>
      <span className="small muted" style={{ fontSize: 13 }}>Layout del tuo Bilancio personale: un foglio per mese (giorni × voci, TOT, avanzo a budget), più SPESE, ENTRATE, CashFlow e l'elenco dei movimenti. Le formule sono vere.</span>
      <label className="campo">Anno
        <select value={anno} onChange={(e) => setAnno(Number(e.target.value))}>{(anni.length ? anni : [anno]).map((a) => <option key={a} value={a}>{a}</option>)}</select>
      </label>
      <div className="due">
        <button type="button" className="btn pieno" disabled={!!lavoro} onClick={() => esegui('layout', 'telefono')}>{lavoro === 'layout-telefono' ? 'Preparo…' : `Scarica ${anno}`}</button>
        <button type="button" className="btn bordo" disabled={!!lavoro || !drive} onClick={() => esegui('layout', 'drive')} title={drive ? '' : 'Collega o riconnetti Google Drive'}>{lavoro === 'layout-drive' ? 'Salvo…' : 'Salva su Drive'}</button>
      </div>
      <span className="small muted" style={{ fontSize: 13 }}>Tutti i dati, dal 2007 a oggi, in un unico file con una scheda per tipo (movimenti, conti, categorie, budget, previsioni, ricorrenti).</span>
      <div className="due">
        <button type="button" className="btn" disabled={!!lavoro} onClick={() => esegui('dati', 'telefono')}>{lavoro === 'dati-telefono' ? 'Preparo…' : 'Scarica tutti i dati'}</button>
        <button type="button" className="btn bordo" disabled={!!lavoro || !drive} onClick={() => esegui('dati', 'drive')}>{lavoro === 'dati-drive' ? 'Salvo…' : 'Salva su Drive'}</button>
      </div>
      {s.drive.collegato && <span className="small muted">Ogni mese l'app salva da sola una copia in Drive → Bilancio → Export.</span>}
    </section>
  );
}
