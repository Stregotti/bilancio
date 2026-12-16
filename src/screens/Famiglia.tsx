// Contabilità di Famiglia: scelta della contabilità, impostazione iniziale e "Regola i conti".
import { Fragment, useEffect, useState } from 'react';
import { cambiaContabilita, storeFamiglia, storePersonale, useContabilita, useStatoDi } from '../data/store';
import type { Categoria, Conto } from '../data/types';
import { categorieFamigliaDefault, COLORI_CONTO, idContributo } from '../data/defaults';
import { creditoFamiglia, euro, oggi } from '../data/calc';
import { conguagliDaRegistrare, contiFamiglia, contoAnticipi, debitiFamiglia, registraConguaglio, registraMioConguaglio, regolaDebito, saldoTraVoi, type Debito } from '../data/famiglia';
import { collegaFamigliaCondivisa, famigliaImpostata } from '../data/sync';
import { condividiFoglio, condivisoCon, pickerDisponibile, scegliFoglioCondiviso } from '../google/foglio';
import { tokenValido } from '../google/auth';
import { Icona, Info, toast, vai } from '../ui/comuni';

/** Passa all'altra contabilità; la prima volta che si apre la Famiglia porta all'impostazione. */
export function apriContabilita(n: 'personale' | 'famiglia') {
  if (n === 'famiglia' && !storeFamiglia.get().impostazioni.membri?.length) { vai('altro/famiglia'); return; }
  cambiaContabilita(n);
}

/** Pillola in Home: Personale ⇄ Famiglia. */
export function SceltaContabilita() {
  const c = useContabilita();
  const [aperta, setAperta] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="pillola" aria-expanded={aperta} onClick={() => setAperta(!aperta)}>
        {c === 'famiglia' ? 'Famiglia' : 'Personale'} <Icona nome="giu" size={14} spessore={2.4} />
      </button>
      {aperta && (
        <div className="menu-contab" role="menu">
          {(['personale', 'famiglia'] as const).map((n) => (
            <button type="button" role="menuitemradio" aria-checked={c === n} key={n} onClick={() => { setAperta(false); apriContabilita(n); }}>
              <span className={`pallino-contab ${n}`} />{n === 'famiglia' ? 'Famiglia' : 'Personale'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Impostazione iniziale (e modifica dei componenti) ----------
export function ImpostaFamiglia() {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  const membri = fam.impostazioni.membri ?? [];
  const [nomi, setNomi] = useState([membri[0]?.nome ?? '', membri[1]?.nome ?? '']);
  const [quota1, setQuota1] = useState(String(Math.round((fam.impostazioni.quote?.[membri[0]?.id ?? 'm1'] ?? 0.5) * 100)));
  const [soglia, setSoglia] = useState(String(fam.impostazioni.sogliaConguaglio ?? 500));
  const [io, setIo] = useState(pers.impostazioni.membroId ?? membri[0]?.id ?? 'm1');
  const prima = membri.length === 0;
  const [modo, setModo] = useState<'scelta' | 'crea' | 'unisci'>(prima ? 'scelta' : 'crea');

  async function salva() {
    if (!nomi[0].trim() || !nomi[1].trim()) return toast('Scrivi i nomi dei due componenti');
    const nuovi = [{ id: membri[0]?.id ?? 'm1', nome: nomi[0].trim() }, { id: membri[1]?.id ?? 'm2', nome: nomi[1].trim() }];
    const q1 = Math.min(100, Math.max(0, Number(quota1.replace(',', '.')) || 50)) / 100;
    await storeFamiglia.salvaImpostazioni({ membri: nuovi, quote: { [nuovi[0].id]: q1, [nuovi[1].id]: 1 - q1 }, sogliaConguaglio: Math.max(0, Number(soglia.replace(/\./g, '').replace(',', '.')) || 500) });
    // Categorie: le entrate "Contributo …" prendono i nomi; quelle mancanti vengono aggiunte.
    const base = categorieFamigliaDefault(nuovi);
    let cat: Categoria[] = fam.categorie.map((c) => { const n = nuovi.find((m) => idContributo(m.id) === c.id); return n ? { ...c, nome: `Contributo ${n.nome}` } : c; });
    cat = [...cat, ...base.filter((b) => b.id.startsWith('fe-contributo-') && !cat.some((c) => c.id === b.id))];
    await storeFamiglia.salvaCategorie(cat);
    // Un conto tecnico "Anticipato da …" per componente: lì vanno le spese comuni pagate con soldi propri.
    for (const [i, m] of nuovi.entries()) {
      const esistente = fam.conti.find((c) => c.membro === m.id);
      const conto: Conto = esistente
        ? { ...esistente, nome: `Anticipato da ${m.nome}` }
        : { id: `f-anticipi-${m.id}`, nome: `Anticipato da ${m.nome}`, tipo: 'temporaneo', saldoIniziale: 0, dataSaldoIniziale: '2000-01-01', liquidita: false, nelPatrimonio: true, attivo: true, ordine: 90 + i, colore: COLORI_CONTO[(i + 4) % COLORI_CONTO.length], membro: m.id };
      await storeFamiglia.salvaConto(conto);
    }
    await storePersonale.salvaImpostazioni({ membroId: io });
    // Nella contabilità personale serve un conto "Famiglia" come destinazione dei contributi e origine dei rimborsi.
    if (!pers.conti.some((c) => c.id === 'c-comune')) {
      await storePersonale.salvaConto({ id: 'c-comune', nome: 'Conto comune (Famiglia)', tipo: 'cc', saldoIniziale: 0, dataSaldoIniziale: '2000-01-01', liquidita: false, nelPatrimonio: false, attivo: true, ordine: 50, colore: '#3B4A9C' });
    }
    toast(prima ? 'Contabilità di Famiglia pronta' : 'Componenti aggiornati');
    cambiaContabilita('famiglia');
    vai(prima ? 'altro/conti' : 'altro');
  }

  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : vai('home'))}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>{prima ? 'Contabilità di Famiglia' : 'Componenti della Famiglia'}</h1>
        <Info a="famiglia" />
      </header>
      {modo === 'scelta' ? (
        <main className="pagina">
          <p className="small muted" style={{ margin: 0 }}>Una contabilità a parte per le spese di casa e dei figli, con i suoi conti, le sue categorie e il suo foglio su Google Drive, condiviso tra i due componenti.</p>
          <button type="button" className="scheda pad" style={{ textAlign: 'left', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 4 }} onClick={() => setModo('unisci')}>
            <b style={{ fontSize: 15 }}>Unisciti alla Famiglia condivisa con te</b>
            <span className="small muted">L'altro componente l'ha già creata e ti ha condiviso il foglio "Bilancio — Famiglia".</span>
          </button>
          <button type="button" className="scheda pad" style={{ textAlign: 'left', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 4 }} onClick={() => setModo('crea')}>
            <b style={{ fontSize: 15 }}>Crea una nuova contabilità di Famiglia</b>
            <span className="small muted">Sei il primo a usarla: poi potrai condividerla.</span>
          </button>
        </main>
      ) : modo === 'unisci' ? <UnisciFamiglia /> : (
      <main className="pagina">
        {prima && <p className="small muted" style={{ margin: 0 }}>Una contabilità a parte per le spese di casa e dei figli, con i suoi conti (es. conto cointestato, conto del mutuo), le sue categorie e il suo foglio su Google Drive. Le spese comuni che paghi con i tuoi soldi e i tuoi contributi arrivano qui da soli.</p>}
        <label className="campo">Primo componente<input value={nomi[0]} onChange={(e) => setNomi([e.target.value, nomi[1]])} placeholder="Nome" /></label>
        <label className="campo">Secondo componente<input value={nomi[1]} onChange={(e) => setNomi([nomi[0], e.target.value])} placeholder="Nome" /></label>
        {!prima && (
          <>
            <b style={{ fontSize: 15, marginTop: 8, display: 'flex', alignItems: 'center' }}>Spese anticipate tra voi<Info a="famiglia/saldo" piccola /></b>
            <div className="due">
              <label className="campo">Quota di {nomi[0] || 'primo'} (%)<input inputMode="decimal" value={quota1} onChange={(e) => setQuota1(e.target.value)} /></label>
              <label className="campo">Quota di {nomi[1] || 'secondo'} (%)<input value={String(100 - (Math.min(100, Math.max(0, Number(quota1.replace(',', '.')) || 0))))} disabled /></label>
            </div>
            <label className="campo">Avvisami in Da fare quando lo sbilancio supera (€)<input inputMode="decimal" value={soglia} onChange={(e) => setSoglia(e.target.value)} /></label>
          </>
        )}
        <span className="small muted">Su questo telefono, la contabilità personale è di</span>
        <div className="segmenti">
          {['m1', 'm2'].map((id, i) => <button type="button" key={id} aria-pressed={io === (membri[i]?.id ?? id)} onClick={() => setIo(membri[i]?.id ?? id)}>{nomi[i].trim() || `Componente ${i + 1}`}</button>)}
        </div>
        <button type="button" className="btn pieno largo" onClick={salva}>{prima ? 'Crea la contabilità di Famiglia' : 'Salva'}</button>
        {prima && <p className="small muted" style={{ margin: 0 }}>Dopo aggiungi i conti della Famiglia, oppure importa un file di avvio da Altro → Dati.</p>}
        {!prima && !fam.drive.condiviso && <CondividiFamiglia />}
      </main>
      )}
    </>
  );
}

// ---------- Saldo tra i componenti, conguaglio ----------
function SaldoTraVoiScheda() {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  const sv = fam.pronto ? saldoTraVoi() : null;
  const io = pers.impostazioni.membroId;
  const contiP = pers.conti.filter((c) => c.attivo && c.tipo !== 'carta' && c.liquidita);
  const [apri, setApri] = useState(false);
  const [importo, setImporto] = useState('');
  const [conto, setConto] = useState(pers.impostazioni.contoPredefinitoId || contiP[0]?.id || '');
  const [contoDa, setContoDa] = useState<Record<string, string>>({});
  const daRegistrare = fam.pronto ? conguagliDaRegistrare() : [];
  if (!sv || sv.righe.length < 2) return null;
  const tocca = io === sv.da?.membroId || io === sv.a?.membroId;
  const nome = (id: string) => sv.righe.find((r) => r.membroId === id)?.nome ?? '';

  async function registra() {
    const v = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || sv!.importo) * 100) / 100;
    if (!sv!.da || !sv!.a || v <= 0) return;
    if (!confirm(`Registro il bonifico di ${euro(v, true)} da ${sv!.da.nome} a ${sv!.a.nome}${tocca ? ', anche sul tuo conto' : ''}?`)) return;
    await registraConguaglio(sv!.da.membroId, sv!.a.membroId, v, tocca ? conto : undefined);
    toast('Conguaglio registrato');
    setApri(false); setImporto('');
  }

  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center' }}>Saldo tra voi<Info a="famiglia/saldo" piccola /></b>
      <div className="small" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 4 }}>
        <span className="muted">Spese anticipate</span><span className="muted" style={{ textAlign: 'right' }}>Pagato</span><span className="muted" style={{ textAlign: 'right' }}>Sua quota</span>
        {sv.righe.map((r) => (
          <Fragment key={r.membroId}><span>{r.nome} ({Math.round(r.quota * 100)}%)</span><span className="num" style={{ textAlign: 'right' }}>{euro(r.anticipato, true)}</span><span className="num" style={{ textAlign: 'right' }}>{euro(r.dovuto, true)}</span></Fragment>
        ))}
      </div>
      {sv.importo > 0
        ? <div style={{ fontSize: 15 }}><b>{sv.da!.nome} deve {euro(sv.importo, true)} a {sv.a!.nome}</b><div className="small muted">La differenza resta aperta e si aggiorna con le prossime spese.{sv.importo >= sv.soglia ? ` Supera la soglia di ${euro(sv.soglia, true)}: potete chiuderla con un bonifico.` : ''}</div></div>
        : <div className="ok-text" style={{ fontSize: 14 }}><b>In pari:</b> ognuno ha pagato la sua quota.</div>}
      {sv.importo > 0 && !apri && <button type="button" className="btn" onClick={() => { setApri(true); setImporto(String(sv.importo).replace('.', ',')); }}>Chiudi con un bonifico</button>}
      {apri && sv.da && sv.a && (
        <>
          <label className="campo">Importo del bonifico (proposto: tutta la differenza)<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} /></label>
          {tocca && (
            <label className="campo">{io === sv.da?.membroId ? 'Dal tuo conto' : 'Sul tuo conto'}
              <select value={conto} onChange={(e) => setConto(e.target.value)}>{contiP.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
            </label>
          )}
          <p className="small muted" style={{ margin: 0 }}>Bonifico da {sv.da!.nome} a {sv.a!.nome}, con data di oggi. {tocca ? "L'altro componente lo troverà in Da fare per registrarlo sul suo conto." : ''}</p>
          <div className="due">
            <button type="button" className="btn bordo" onClick={() => setApri(false)}>Annulla</button>
            <button type="button" className="btn pieno" onClick={registra}>Registra bonifico</button>
          </div>
        </>
      )}
      {daRegistrare.map((m) => {
        const dallaFam = m.causale === 'rimborso_componente' || m.causale === 'restituzione_contributo';
        const pago = m.causale === 'contributo_componente' || (!dallaFam && contoAnticipi(io ?? '', fam.conti)?.id === m.contoId);
        const altro = fam.conti.find((c) => c.id === (pago ? m.contoDestId : m.contoId))?.membro ?? '';
        return (
          <div key={m.id} className="avviso-famiglia small" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <b>{m.causale === 'contributo_componente' ? `Contributo alla Famiglia (${fam.conti.find((c) => c.id === m.contoId)?.nome ?? ''})` : dallaFam ? (m.causale === 'rimborso_componente' ? 'Rimborso spese anticipate dalla Famiglia' : 'Restituzione contributo dalla Famiglia') : pago ? `Bonifico di conguaglio a ${nome(altro)}` : `Bonifico di conguaglio da ${nome(altro)}`}: {euro(Math.abs(m.importo), true)} del {m.data.split('-').reverse().join('/')}</b>
            <label className="campo">{pago ? 'Dal tuo conto' : 'Sul tuo conto'}
              <select value={contoDa[m.id] ?? conto} onChange={(e) => setContoDa({ ...contoDa, [m.id]: e.target.value })}>{contiP.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
            </label>
            <button type="button" className="btn pieno" onClick={async () => { await registraMioConguaglio(m, contoDa[m.id] ?? conto); toast('Registrato sul tuo conto'); }}>Registra sul mio conto</button>
          </div>
        );
      })}
    </section>
  );
}

// ---------- Condivisione (telefono di chi ha creato la Famiglia) ----------
function CondividiFamiglia() {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  const altro = (fam.impostazioni.membri ?? []).find((m) => m.id !== pers.impostazioni.membroId);
  const [email, setEmail] = useState('');
  const [con, setCon] = useState<{ email: string; nome: string }[] | null>(null);
  const [invio, setInvio] = useState(false);
  const id = fam.drive.foglioId;
  useEffect(() => { if (id && tokenValido()) condivisoCon(id).then(setCon).catch(() => setCon(null)); }, [id]);

  async function condividi() {
    if (!id) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return toast("Scrivi un indirizzo email valido");
    setInvio(true);
    try {
      await condividiFoglio(id, email.trim(), `Ti ho condiviso la nostra contabilità di Famiglia. Apri l'app Bilancio → Altro → Famiglia → "Unisciti alla Famiglia condivisa con te".`);
      toast('Foglio condiviso: arriva un\'email di Google');
      setEmail('');
      setCon(await condivisoCon(id));
    } catch (e) { toast((e as Error).message); } finally { setInvio(false); }
  }

  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center' }}>Condividi con {altro?.nome || "l'altro componente"}<Info a="famiglia/crea" piccola /></b>
      {!id || !tokenValido()
        ? <span className="small muted">Collega Google Drive e sincronizza almeno una volta: poi potrai condividere il foglio della Famiglia.</span>
        : (
          <>
            {con && con.length > 0 && <span className="small">Già condiviso con: <b>{con.map((c) => c.nome || c.email).join(', ')}</b></span>}
            <label className="campo">Email Google di {altro?.nome || "dell'altro componente"}<input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@gmail.com" /></label>
            <button type="button" className="btn pieno" disabled={invio} onClick={condividi}>{invio ? 'Condivido…' : 'Condividi il foglio'}</button>
            <span className="small muted">Riceverà un'email da Google. Poi, sul suo telefono: Altro → Famiglia → "Unisciti alla Famiglia condivisa con te".</span>
          </>
        )}
    </section>
  );
}

// ---------- Unirsi a una Famiglia condivisa (telefono dell'altro componente) ----------
function UnisciFamiglia() {
  const pers = useStatoDi('personale');
  const fam = useStatoDi('famiglia');
  const [fase, setFase] = useState<'scegli' | 'carico' | 'chi'>(fam.drive.condiviso && fam.drive.foglioId ? 'chi' : 'scegli');
  const membri = fam.impostazioni.membri ?? [];
  const collegato = pers.drive.collegato && !!tokenValido();

  async function scegli() {
    try {
      const f = await scegliFoglioCondiviso();
      if (!f) return;
      setFase('carico');
      await collegaFamigliaCondivisa(f.id, f.link);
      if (!(storeFamiglia.get().impostazioni.membri ?? []).length) {
        await storeFamiglia.salvaDrive({ foglioId: undefined, link: undefined, condiviso: false, collegato: false });
        setFase('scegli');
        return toast('Questo foglio non è una contabilità di Famiglia: scegli "Bilancio — Famiglia"');
      }
      setFase('chi');
    } catch (e) { setFase('scegli'); toast((e as Error).message); }
  }

  async function sonoIo(id: string) {
    await storePersonale.salvaImpostazioni({ membroId: id });
    if (!storePersonale.get().conti.some((c) => c.id === 'c-comune')) {
      await storePersonale.salvaConto({ id: 'c-comune', nome: 'Conto comune (Famiglia)', tipo: 'cc', saldoIniziale: 0, dataSaldoIniziale: '2000-01-01', liquidita: false, nelPatrimonio: false, attivo: true, ordine: 50, colore: '#3B4A9C' });
    }
    toast('Sei collegato alla Famiglia');
    cambiaContabilita('famiglia');
    vai('home');
  }

  return (
    <main className="pagina">
      {fase === 'scegli' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: -12 }}><Info a="famiglia/unisciti" piccola /></div>
          <p className="small muted" style={{ margin: 0 }}>Scegli il foglio "Bilancio — Famiglia" che ti è stato condiviso. L'app userà solo quel file: il resto del tuo Drive resta privato.</p>
          {!collegato
            ? <><div className="avviso-famiglia small">Prima collega il tuo Google Drive: la tua contabilità personale resta nel tuo Drive.</div><button type="button" className="btn pieno largo" onClick={() => vai('altro/drive')}>Collega Google Drive</button></>
            : !pickerDisponibile()
              ? <div className="avviso-famiglia small">La scelta dei file di Google non è ancora attiva in questa versione dell'app.</div>
              : <button type="button" className="btn pieno largo" onClick={scegli}>Scegli il foglio condiviso</button>}
        </>
      )}
      {fase === 'carico' && <div className="vuoto">Scarico la contabilità di Famiglia…</div>}
      {fase === 'chi' && (
        <>
          <p style={{ margin: 0 }}>Contabilità di Famiglia collegata. Chi sei tu?</p>
          {membri.map((m) => <button type="button" key={m.id} className="btn largo" onClick={() => sonoIo(m.id)}>{m.nome}</button>)}
        </>
      )}
    </main>
  );
}

// ---------- Regola i conti ----------
export function RegolaConti() {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  const [aperto, setAperto] = useState<string | null>(null);
  const [daConto, setDaConto] = useState('');
  const [versoConto, setVersoConto] = useState('');
  const debiti = fam.pronto ? debitiFamiglia() : [];
  const io = pers.impostazioni.membroId;
  const creditoPersonale = creditoFamiglia(pers.movimenti);
  const contiF = contiFamiglia(fam.conti);
  const contiP = pers.conti.filter((c) => c.attivo && c.tipo !== 'carta' && c.liquidita);
  const indietro = () => (history.length > 1 ? history.back() : vai('home'));

  async function esegui(d: Debito, modo: 'rimborso' | 'contributo') {
    try {
      const da = daConto || contiF[0]?.id;
      const verso = versoConto || pers.impostazioni.contoPredefinitoId || contiP[0]?.id;
      if (modo === 'contributo' && !confirm(`Le spese anticipate da ${d.nome} (${euro(d.importo, true)}) diventano un suo contributo alla Famiglia, senza rimborso. Procedo?`)) return;
      await regolaDebito(d, modo, { daContoFamigliaId: da, versoContoPersonaleId: verso });
      toast(modo === 'rimborso' ? 'Rimborso registrato' : 'Registrato come contributo');
      setAperto(null);
    } catch (e) { toast((e as Error).message); }
  }

  return (
    <>
      <header className="testata-chiara" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <button type="button" className="icona-btn" aria-label="Indietro" onClick={indietro}><Icona nome="sx" /></button>
        <h1 style={{ fontSize: 20, flex: 1 }}>Regola i conti</h1>
        <Info a="famiglia/regola" />
      </header>
      <main className="pagina">
        {!famigliaImpostata() ? (
          <div className="scheda vuoto">
            La contabilità di Famiglia non è ancora impostata.
            <button type="button" className="btn pieno largo" style={{ marginTop: 12 }} onClick={() => vai('altro/famiglia')}>Imposta la Famiglia</button>
          </div>
        ) : (
          <>
            <SaldoTraVoiScheda />
            <h2 style={{ margin: '8px 0 0', fontSize: 16 }}>Spese anticipate, per componente</h2>
            <p className="small muted" style={{ margin: 0 }}>Si bilanciano tra voi qui sopra. In alternativa la Famiglia può rimborsarle dal conto comune, oppure chi le ha anticipate può lasciarle come suo contributo (abbuono): in entrambi i casi escono dal saldo tra voi.</p>
            {debiti.length === 0 && <div className="scheda pad ok-text" style={{ fontSize: 14 }}><b>Nessuna spesa anticipata aperta.</b></div>}
            {debiti.map((d) => (
              <section key={d.membroId} className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <b>La Famiglia deve a {d.nome}</b><b className="num" style={{ fontSize: 18 }}>{euro(d.importo, true)}</b>
                </div>
                {aperto === d.membroId ? (
                  <>
                    <label className="campo">Rimborso dal conto della Famiglia
                      <select value={daConto || contiF[0]?.id || ''} onChange={(e) => setDaConto(e.target.value)}>
                        {contiF.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </select>
                    </label>
                    {d.membroId === io && (
                      <label className="campo">Sul tuo conto
                        <select value={versoConto || pers.impostazioni.contoPredefinitoId || contiP[0]?.id || ''} onChange={(e) => setVersoConto(e.target.value)}>
                          {contiP.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                      </label>
                    )}
                    <p className="small muted" style={{ margin: 0 }}>Registra il bonifico che fate dal conto della Famiglia{d.membroId === io ? ', anche nella tua contabilità' : ''}, con data di oggi ({oggi().split('-').reverse().join('/')}).</p>
                    <div className="due">
                      <button type="button" className="btn bordo" onClick={() => setAperto(null)}>Annulla</button>
                      <button type="button" className="btn pieno" disabled={!contiF.length} onClick={() => esegui(d, 'rimborso')}>Registra rimborso</button>
                    </div>
                  </>
                ) : (
                  <div className="due">
                    <button type="button" className="btn" onClick={() => esegui(d, 'contributo')}>Abbuona (contributo)</button>
                    <button type="button" className="btn pieno" onClick={() => setAperto(d.membroId)}>Rimborsa</button>
                  </div>
                )}
              </section>
            ))}
            {Math.abs(creditoPersonale - (debiti.find((d) => d.membroId === io)?.importo ?? 0)) > 0.01 && (
              <p className="small muted" style={{ margin: 0 }}>
                Nella tua contabilità personale le spese comuni da rimborsare sono {euro(creditoPersonale, true)}: la differenza riguarda spese inserite prima di impostare la Famiglia, che puoi segnare come rimborsate da Movimenti → Comuni.
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
