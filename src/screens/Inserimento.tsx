import { Info } from '../ui/comuni';
import { useEffect, useMemo, useState } from 'react';
import { contabilitaAttiva, storePersonale, useContabilita, useStatoDi } from '../data/store';
import { bonificoAComponente, categoriaFamigliaProposta, componenteDi, contiNelModulo, PREFISSO_FAMIGLIA, PREFISSO_MEMBRO, registraDallaFamiglia, contiFamiglia, contoFamigliaPerContributo, quoteFamiglia, ricordaAbbinamento, type VersoComponente } from '../data/famiglia';
import { famigliaImpostata } from '../data/sync';
import { NoteCollegate } from './Note';
import { MotivoBonifico, OpzioniContiAltri } from '../ui/ContiAltri';
import { store, useStato } from '../data/store';
import type { Movimento, TipoMovimento } from '../data/types';
import { euro, oggi, euroVisibile } from '../data/calc';
import { Icona, Selettore, toast, vai } from '../ui/comuni';

const CAUSALI: { v: NonNullable<Movimento['causale']>; t: string }[] = [
  { v: 'contributo_famiglia', t: 'Contributo Famiglia' },
  { v: 'addebito_carta', t: 'Addebito carta' },
  { v: 'prelievo', t: 'Prelievo contanti' },
  { v: 'altro', t: 'Tra conti' },
];

// Movimenti nati da un'operazione del Patrimonio (versamento, vendita, estinzione): l'altro lato è una posizione,
// non un conto. Qui si cambiano solo descrizione e note; importo, data e conto dalla scheda della posizione.
const DA_PATRIMONIO = new Set(['investimento', 'disinvestimento', 'estinzione']);

export function Inserimento({ id }: { id?: string | null }) {
  const s = useStato();
  const m = id ? s.movimenti.find((x) => x.id === id) : undefined;
  if (m && m.tipo === 'giroconto' && m.posizioneId && DA_PATRIMONIO.has(m.causale ?? '')) return <MovimentoPatrimonio m={m} />;
  return <ModuloMovimento id={id} />;
}

function MovimentoPatrimonio({ m }: { m: Movimento }) {
  const s = useStato();
  const [descrizione, setDescrizione] = useState(m.descrizione ?? '');
  const pos = s.patrimonio.find((p) => p.id === m.posizioneId);
  const conto = s.conti.find((c) => c.id === (m.causale === 'disinvestimento' ? m.contoDestId : m.contoId));
  const tipo = m.causale === 'investimento' ? 'Versamento' : m.causale === 'disinvestimento' ? 'Vendita / rimborso' : 'Estinzione parziale';
  const chiudi = () => (history.length > 1 ? history.back() : vai('movimenti'));
  async function salva() {
    await store.salvaMovimento({ ...m, descrizione: descrizione.trim() || undefined });
    toast('Movimento aggiornato');
    chiudi();
  }
  const riga = (t: string, v: string) => <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 16, fontSize: 14 }}><span className="muted">{t}</span><b style={{ textAlign: 'right' }}>{v}</b></div>;
  return (
    <div className="app">
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(8px + env(safe-area-inset-top, 0px)) 12px 0 8px' }}>
        <button type="button" className="icona-btn" aria-label="Chiudi" onClick={chiudi}><Icona nome="chiudi" /></button>
        <b style={{ fontSize: 15 }}>{tipo} · {contabilitaAttiva() === 'famiglia' ? 'Famiglia' : 'Personale'}</b>
        <Info a="patrimonio/operazioni" />
      </header>
      <main className="pagina" style={{ gap: 14 }}>
        <div className="importo-grande num" style={{ color: m.causale === 'disinvestimento' ? 'var(--ok)' : undefined }}>{m.causale === 'disinvestimento' ? '+' : '−'}{euroVisibile(m.importo, true)}</div>
        <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {riga('Data', m.data.split('-').reverse().join('/'))}
          {riga(m.causale === 'disinvestimento' ? 'Arriva sul conto' : 'Dal conto', conto?.nome ?? '—')}
          {riga(m.causale === 'disinvestimento' ? 'Dalla posizione' : 'Verso la posizione', pos ? `${pos.nome} (Patrimonio)` : 'posizione eliminata')}
          <div className="small muted" style={{ marginTop: 4 }}>Nasce da un'operazione del Patrimonio: per cambiare importo, data o conto, o per annullarla, apri la posizione.</div>
          {pos && <button type="button" className="btn bordo" onClick={() => vai(`altro/posizione?id=${pos.id}`)}>Apri {pos.nome}</button>}
        </section>
        <label className="campo">Descrizione<input value={descrizione} onChange={(e) => setDescrizione(e.target.value)} placeholder={tipo} /></label>
        <NoteCollegate collegamento="movimento" a={m.id} titolo="Note" compatta />
        <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      </main>
    </div>
  );
}

function ModuloMovimento({ id }: { id?: string | null }) {
  const s = useStato();
  const esistente = id ? s.movimenti.find((m) => m.id === id) : undefined;
  const conti = s.conti.filter((c) => c.attivo);
  const predefinito = s.impostazioni.contoPredefinitoId && conti.some((c) => c.id === s.impostazioni.contoPredefinitoId) ? s.impostazioni.contoPredefinitoId : conti[0]?.id ?? '';

  // Bonifico dalla Famiglia a un componente (rimborso di spese anticipate o restituzione di contributi).
  const membroEsistente = esistente ? componenteDi(esistente) : undefined;
  const [tipo, setTipo] = useState<TipoMovimento>(membroEsistente ? 'giroconto' : esistente?.tipo ?? 'spesa');
  const [cifre, setCifre] = useState(esistente ? String(Math.round(Math.abs(esistente.importo) * 100)) : '');
  const [rettifica, setRettifica] = useState(!membroEsistente && (esistente?.importo ?? 0) < 0);
  const [modoComp, setModoComp] = useState<VersoComponente>(esistente?.causale === 'rimborso_componente' ? 'rimborso' : 'restituzione');
  const pers = useStatoDi('personale');
  const contiMiei = pers.conti.filter((c) => c.attivo && c.tipo !== 'carta' && c.tipo !== 'temporaneo');
  const mioSpecchio = esistente ? pers.movimenti.find((m) => m.id === `${esistente.id}-p` && !m.eliminato) : undefined;
  const [contoMio, setContoMio] = useState(mioSpecchio?.contoDestId ?? contiMiei[0]?.id ?? '');
  const [data, setData] = useState(esistente?.data ?? oggi());
  const iniziali = esistente ? contiNelModulo(esistente, contabilitaAttiva()) : undefined;
  const [contoId, setContoId] = useState(iniziali?.da ?? predefinito);
  const [contoDestId, setContoDestId] = useState(iniziali?.a ?? '');
  const [categoriaId, setCategoriaId] = useState(esistente?.categoriaId ?? '');
  const [causale, setCausale] = useState<Movimento['causale']>(esistente?.causale ?? (contabilitaAttiva() === 'famiglia' ? 'altro' : 'contributo_famiglia'));
  const [descrizione, setDescrizione] = useState(esistente?.descrizione ?? '');
  const [comune, setComune] = useState(esistente?.comune ?? false);
  // Una spesa comune va sempre per intero alla Famiglia: la divisione tra voi la fa il «Saldo tra voi».
  const eraParziale = !!esistente?.comune && (esistente.quotaComune ?? 1) < 1;
  const contab = useContabilita();
  const fam = useStatoDi('famiglia');
  const conFamiglia = contab === 'personale' && famigliaImpostata();
  const [categoriaFamigliaId, setCategoriaFamigliaId] = useState(esistente?.categoriaFamigliaId ?? '');
  const [contoFamigliaId, setContoFamigliaId] = useState(esistente?.contoFamigliaId ?? '');
  // Categoria della Famiglia proposta dalla mia categoria (finché non la cambio a mano).
  const [famScelta, setFamScelta] = useState(!!esistente?.categoriaFamigliaId);
  useEffect(() => {
    if (!comune || !conFamiglia || famScelta) return;
    setCategoriaFamigliaId(categoriaFamigliaProposta(s.categorie.find((c) => c.id === categoriaId), fam.categorie));
  }, [comune, categoriaId, conFamiglia, famScelta, fam.categorie]);
  const [tutte, setTutte] = useState(false);

  const importo = parseInt(cifre || '0', 10) / 100;
  const io = pers.impostazioni.membroId;
  const versoMembro = tipo === 'giroconto' && contab === 'famiglia' && contoDestId.startsWith('membro:');
  const perMe = versoMembro && contoDestId.slice(7) === io;
  // Personale: giroconto da o verso un conto della Famiglia.
  const daFam = tipo === 'giroconto' && contab === 'personale' && contoId.startsWith(PREFISSO_FAMIGLIA);
  const versoFam = tipo === 'giroconto' && contab === 'personale' && contoDestId.startsWith(PREFISSO_FAMIGLIA);
  // Famiglia: contributo dal conto personale di un componente.
  const daMembro = tipo === 'giroconto' && contab === 'famiglia' && contoId.startsWith(PREFISSO_MEMBRO);
  const daMe = daMembro && contoId.slice(PREFISSO_MEMBRO.length) === io;
  // Conto della Famiglia su cui arriva il contributo: scelto, quello già usato da questo movimento, o quello proposto.
  const contoFamVisto = contoFamigliaId || (esistente && fam.movimenti.find((x) => x.id === `pers-${esistente.id}` && !x.eliminato)?.contoId)
    || (conFamiglia ? contoFamigliaPerContributo({ id: esistente?.id ?? '', data, tipo: 'giroconto', importo, contoId, causale: 'contributo_famiglia', descrizione } as Movimento) : '') || '';
  const categorieTipo = s.categorie.filter((c) => c.attiva && c.tipo === (tipo === 'entrata' ? 'entrata' : 'spesa'));

  // "Più usate": le categorie più frequenti negli ultimi movimenti di questo tipo.
  const piuUsate = useMemo(() => {
    const conta = new Map<string, number>();
    s.movimenti.filter((m) => !m.eliminato && m.tipo === tipo && m.categoriaId).slice(-400).forEach((m) => conta.set(m.categoriaId!, (conta.get(m.categoriaId!) ?? 0) + 1));
    const ordinate = [...conta.entries()].sort((a, b) => b[1] - a[1]).map(([cid]) => cid);
    const base = tipo === 'spesa' ? ['s-alimentari', 's-cene', 's-carburante', 's-uscite', 's-non-alimentari', 's-pranzi-di-lavoro', 's-spese-mediche', 's-regali'] : ['e-paga-lavoro', 'e-consulting-calls', 'e-bonus-premi', 'e-rimborsi-lavoro', 'e-rimborsi-fiscali', 'e-altri-redditi'];
    const ids = [...new Set([...ordinate, ...base])].filter((x) => categorieTipo.some((c) => c.id === x)).slice(0, 8);
    if (categoriaId && !ids.includes(categoriaId)) ids.unshift(categoriaId);
    return ids.map((x) => categorieTipo.find((c) => c.id === x)!).filter(Boolean);
  }, [s.movimenti, tipo, categorieTipo.length, categoriaId]);

  const premi = (k: string) => {
    if (k === '⌫') setCifre(cifre.slice(0, -1));
    else setCifre((cifre + k).replace(/^0+/, '').slice(0, 9));
  };

  // Spesa comune: non è una spesa mia, la categoria è solo quella della Famiglia.
  const soloFamiglia = tipo === 'spesa' && contab === 'personale' && comune;
  const quotaAltri = conFamiglia ? 1 - (quoteFamiglia().get(store.get().impostazioni.membroId ?? '') ?? 0.5) : 0.5;

  const cambiaTipo = (t: TipoMovimento) => { setTipo(t); setCategoriaId(''); setTutte(false); };

  async function salva(nuova: boolean) {
    if (importo <= 0) return toast('Inserisci un importo');
    if (!contoId) return toast('Scegli il conto');
    if (tipo === 'giroconto' && (!contoDestId || contoDestId === contoId)) return toast('Scegli il conto di destinazione');
    if (daFam && versoFam) return toast('Per un giroconto tra due conti della Famiglia usa la contabilità di Famiglia');
    if (daMembro && versoMembro) return toast('Da un componente all\'altro: usa «Chiudi con un bonifico» nel Saldo tra voi');
    if (tipo !== 'giroconto' && !categoriaId && !soloFamiglia) return toast('Scegli la categoria');
    if (tipo === 'giroconto' && contoDestId.startsWith('membro:')) {
      await bonificoAComponente({ membroId: contoDestId.slice(7), modo: modoComp, daContoId: contoId, importo, data, descrizione: descrizione.trim() || undefined,
        contoPersonaleId: perMe && !esistente?.id.startsWith('pers-') ? contoMio : undefined, id: esistente?.id, creatoIl: esistente?.creatoIl });
      toast(esistente ? 'Movimento aggiornato' : 'Bonifico registrato');
      if (nuova) { setCifre(''); setDescrizione(''); } else history.length > 1 ? history.back() : vai('home');
      return;
    }
    const salvato = await store.salvaMovimento({
      id: esistente?.id,
      creatoIl: esistente?.creatoIl,
      tipo, data, contoId,
      importo: tipo === 'spesa' && rettifica ? -importo : importo,
      contoDestId: tipo === 'giroconto' ? contoDestId : undefined,
      causale: tipo !== 'giroconto' ? undefined : daFam ? (modoComp === 'rimborso' ? 'rimborso_componente' : 'restituzione_contributo') : versoFam ? 'contributo_famiglia' : causale,
      categoriaId: tipo !== 'giroconto' && !soloFamiglia ? categoriaId : undefined,
      descrizione: descrizione.trim() || undefined,
      comune: tipo === 'spesa' && comune ? true : undefined,
      quotaComune: tipo === 'spesa' && comune ? 1 : undefined,
      statoComune: tipo === 'spesa' && comune ? esistente?.statoComune ?? 'da_rimborsare' : undefined,
      categoriaFamigliaId: tipo === 'spesa' && comune && categoriaFamigliaId ? categoriaFamigliaId : undefined,
      contoFamigliaId: tipo === 'giroconto' && !daFam && !versoFam && causale === 'contributo_famiglia' && contoFamVisto ? contoFamVisto : undefined,
    });
    if (daMe && contoMio && !salvato.id.startsWith('pers-')) await registraDallaFamiglia(salvato, contoMio);
    if (tipo === 'spesa' && comune && categoriaId && categoriaFamigliaId) ricordaAbbinamento(categoriaId, categoriaFamigliaId);
    if (contoId !== s.impostazioni.contoPredefinitoId && tipo === 'spesa') store.salvaImpostazioni({ contoPredefinitoId: contoId });
    toast(esistente ? 'Movimento aggiornato' : 'Movimento salvato');
    if (nuova) { setCifre(''); setDescrizione(''); setComune(false); setRettifica(false); setCategoriaId(''); setCategoriaFamigliaId(''); setFamScelta(false); }
    else history.length > 1 ? history.back() : vai('home');
  }

  async function elimina() {
    if (!esistente || !confirm('Eliminare questo movimento?')) return;
    await store.eliminaMovimento(esistente.id);
    if (contab === 'famiglia' && mioSpecchio) await storePersonale.eliminaMovimento(mioSpecchio.id);
    toast('Movimento eliminato');
    history.back();
  }

  const segno = tipo === 'spesa' ? (rettifica ? '+ ' : '− ') : tipo === 'entrata' ? '+ ' : '';
  const macroOrdinate = [...new Set(categorieTipo.map((c) => c.macro))];

  if (conti.length === 0) {
    return (
      <main className="pagina" style={{ paddingTop: 40 }}>
        <h2>Prima aggiungi un conto</h2>
        <p className="muted">Ogni movimento esce da un conto o entra in un conto: aggiungi almeno il tuo conto corrente principale.</p>
        <button type="button" className="btn pieno largo" onClick={() => vai('altro/conti')}>Aggiungi un conto</button>
        <button type="button" className="btn bordo largo" onClick={() => vai('home')}>Indietro</button>
      </main>
    );
  }

  return (
    <div className="app">
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(8px + env(safe-area-inset-top, 0px)) 12px 0 8px' }}>
        <button type="button" className="icona-btn" aria-label="Chiudi" onClick={() => (history.length > 1 ? history.back() : vai('home'))}><Icona nome="chiudi" /></button>
        <b style={{ fontSize: 15 }}>{esistente ? 'Modifica movimento' : 'Nuovo movimento'} · {contab === 'famiglia' ? 'Famiglia' : 'Personale'}</b>
        <div style={{ display: 'flex' }}>
          <Info a="movimenti/inserire" />
          {esistente && <button type="button" className="icona-btn" aria-label="Elimina" onClick={elimina} style={{ color: 'var(--bad-text)' }}><Icona nome="cestino" /></button>}
        </div>
      </header>

      <main className="pagina" style={{ paddingBottom: 0, gap: 14 }}>
        <Selettore etichetta="Tipo di movimento" valore={tipo} onCambia={cambiaTipo}
          valori={[{ v: 'spesa', t: 'Spesa' }, { v: 'entrata', t: 'Entrata' }, { v: 'giroconto', t: 'Giroconto' }]} />

        <div>
          <div className="importo-grande num" style={{ color: tipo === 'entrata' || rettifica ? 'var(--ok)' : undefined }} aria-live="polite">
            {segno}{euroVisibile(importo, true)}
          </div>
          <div className="due" style={{ marginTop: 8 }}>
            <label className="campo"><span className="small">Data</span>
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </label>
            <label className="campo"><span className="small">{tipo === 'giroconto' ? 'Da' : 'Conto'}</span>
              <select value={contoId} onChange={(e) => setContoId(e.target.value)}>
                {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                {tipo === 'giroconto' && <OpzioniContiAltri contabilita={contab} />}
              </select>
            </label>
          </div>
        </div>

        {tipo === 'giroconto' ? (
          <>
            <label className="campo">A
              <select value={contoDestId} onChange={(e) => setContoDestId(e.target.value)}>
                <option value="">Scegli il conto di destinazione</option>
                {contab === 'famiglia' ? (
                  <>
                    <optgroup label="Conti della Famiglia">{conti.filter((c) => c.id !== contoId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>
                    <OpzioniContiAltri contabilita="famiglia" />
                  </>
                ) : (
                  <>
                    {conti.filter((c) => c.id !== contoId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    {!daFam && <OpzioniContiAltri contabilita="personale" escludi={contoId} />}
                  </>
                )}
              </select>
            </label>
            {daMembro && (daMe ? (
              <label className="campo">Esce dal tuo conto
                <select value={contoMio} onChange={(e) => setContoMio(e.target.value)}>{contiMiei.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
              </label>
            ) : <div className="small muted">È un suo contributo alla Famiglia: lo troverà in Da fare, per registrarlo sul suo conto.</div>)}
            {versoMembro && (
              <>
                <MotivoBonifico valore={modoComp} onCambia={setModoComp} />
                {perMe ? (
                  <label className="campo">Arriva sul tuo conto
                    <select value={contoMio} onChange={(e) => setContoMio(e.target.value)}>{contiMiei.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
                  </label>
                ) : <div className="small muted">Lo troverà in Da fare, per registrarlo sul suo conto.</div>}
              </>
            )}
            {daFam && (
              <>
                <div className="small muted">Dalla Famiglia al tuo conto:</div>
                <MotivoBonifico valore={modoComp} onCambia={setModoComp} />
              </>
            )}
            {versoFam && <div className="small muted" style={{ display: 'flex', alignItems: 'center' }}>Verso un conto della Famiglia: conta come <b>&nbsp;contributo alla Famiglia</b>.<Info a="movimenti/giroconto" piccola /></div>}
            {contab === 'personale' && !daFam && !versoFam && (
              <>
                <div className="small muted" style={{ display: 'flex', alignItems: 'center' }}>Causale<Info a="movimenti/giroconto" piccola /></div>
                <div className="chips" role="group" aria-label="Causale">
                  {CAUSALI.map((c) => <button key={c.v} type="button" className="chip" aria-pressed={causale === c.v} onClick={() => setCausale(c.v)}>{c.t}</button>)}
                </div>
              </>
            )}
            {conFamiglia && causale === 'contributo_famiglia' && !daFam && !versoFam && (
              <label className="campo">Arriva sul conto della Famiglia
                <select value={contoFamVisto} onChange={(e) => setContoFamigliaId(e.target.value)}>
                  {contiFamiglia(fam.conti).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
            )}
          </>
        ) : soloFamiglia ? (
          <div className="small muted">Spesa della Famiglia anticipata da te: la categoria è quella della Famiglia, qui sotto.</div>
        ) : (
          <div className="sezione" style={{ gap: 8 }}>
            <div className="sezione-titolo">
              <span className="small muted" style={{ fontWeight: 600, fontSize: 13 }}>{tutte ? 'Tutte le categorie' : 'Più usate'}</span>
              <button type="button" className="link" onClick={() => setTutte(!tutte)}>{tutte ? 'Solo le più usate' : 'Tutte le categorie'}</button>
            </div>
            {!tutte ? (
              <div className="chips">
                {piuUsate.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={categoriaId === c.id} onClick={() => setCategoriaId(c.id)}>{c.nome}</button>)}
              </div>
            ) : (
              macroOrdinate.map((macro) => (
                <div key={macro} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>{macro}</div>
                  <div className="chips">
                    {categorieTipo.filter((c) => c.macro === macro).map((c) => (
                      <button key={c.id} type="button" className="chip" aria-pressed={categoriaId === c.id} onClick={() => { setCategoriaId(c.id); setTutte(false); }}>{c.nome}</button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <label className="campo">Descrizione
          <input type="text" value={descrizione} placeholder={tipo === 'spesa' ? 'Es. supermercato, ristorante…' : 'Facoltativa'} onChange={(e) => setDescrizione(e.target.value)} />
        </label>

        {tipo === 'spesa' && contab === 'personale' && (
          <>
            <div className="due">
              <button type="button" className="interruttore" aria-pressed={rettifica} onClick={() => setRettifica(!rettifica)}><span className="traccia" />Rettifica</button>
              <button type="button" className="interruttore" aria-pressed={comune} onClick={() => setComune(!comune)}><span className="traccia" />Spesa comune</button>
            </div>
            {comune && (
              <div className="avviso-famiglia">
                <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-6px -6px -10px 0' }}><Info a="movimenti/comune" piccola etichetta="Istruzioni: spesa comune" /></div>
                <div>Non conta come spesa personale: resta un credito verso la Famiglia fino al rimborso (o finché non la lasci come contributo).{conFamiglia ? ' Entra in automatico anche nella contabilità di Famiglia.' : ''}</div>
                {conFamiglia && importo > 0 && <div><b>Nel saldo tra voi: +{euro(importo * quotaAltri)}</b> a tuo favore.</div>}
                {eraParziale && <div className="small">Era registrata solo in parte come comune: salvando diventa interamente comune.</div>}
                {conFamiglia && (
                  <div className="campo"><span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>Categoria nella Famiglia <Info a="movimenti/categoria-famiglia" piccola etichetta="Istruzioni: categoria nella Famiglia" /></span>
                    <select aria-label="Categoria nella Famiglia" value={categoriaFamigliaId} onChange={(e) => { setCategoriaFamigliaId(e.target.value); setFamScelta(true); }}>
                      <option value="">Altre spese</option>
                      {[...new Set(fam.categorie.filter((c) => c.tipo === 'spesa' && c.attiva).map((c) => c.macro))].map((m) => (
                        <optgroup key={m} label={m}>{fam.categorie.filter((c) => c.tipo === 'spesa' && c.attiva && c.macro === m).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {tipo === 'spesa' && contab === 'famiglia' && (
          <div className="due">
            <button type="button" className="interruttore" aria-pressed={rettifica} onClick={() => setRettifica(!rettifica)}><span className="traccia" />Rettifica</button>
          </div>
        )}
        {tipo === 'spesa' && rettifica && <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Info a="movimenti/rettifica" piccola etichetta="Istruzioni: rettifica" /><span>Rettifica: l'importo riduce la spesa di questa categoria (rimborsi, resi, ammanchi recuperati).</span></div>}

        {esistente && <NoteCollegate collegamento="movimento" a={esistente.id} titolo="Note" compatta />}

        <div className="piede-inserimento">
          <div className="tastierino">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'].map((k) => (
              <button key={k} type="button" aria-label={k === '⌫' ? 'Cancella' : k} onClick={() => premi(k)}>{k}</button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: esistente ? '1fr' : '1fr 2fr', gap: 8 }}>
            {!esistente && <button type="button" className="btn bordo" style={{ height: 52 }} onClick={() => salva(true)}>Salva e nuova</button>}
            <button type="button" className="btn pieno" style={{ height: 52, fontSize: 16 }} onClick={() => salva(false)}>Salva</button>
          </div>
        </div>
      </main>
    </div>
  );
}
