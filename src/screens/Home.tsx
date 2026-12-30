import { SpecchioSaldo } from './SpecchioSaldo';
import { descriviGiroconto } from '../ui/movimento';
import { Info } from '../ui/comuni';
import { useMemo, useState } from 'react';
import { useContabilita, useStato, useStatoDi } from '../data/store';
import { SceltaContabilita } from './Famiglia';
import { famigliaImpostata } from '../data/sync';
import {
  budgetVoce, contoEconomico, contributiPersonali, contributiRicevuti, creditoFamiglia, euro, euroSegno, giornoInizioPml, macroDiSpesa, nelPeriodo, oggi,
  periodoDi, saldoConto, spostaPeriodo, statoBudget, MESI_BREVI, daIso,
} from '../data/calc';
import { conguagliDaRegistrare, possibiliDoppioni, saldoTraVoi } from '../data/famiglia';
import { AzioniTestata, BarraBudget, Icona, classeStato, vai } from '../ui/comuni';
import { StatoSync } from './Drive';
import { alternaCifre, useCifreNascoste } from '../data/privacy';
import { AvvisoCopertura, useCopertura } from './Copertura';
import { ScadenzeHome } from './ScadenzeHome';

export function Home() {
  const s = useStato();
  const famiglia = useContabilita() === 'famiglia';
  const famS = useStatoDi('famiglia');
  const nascoste = useCifreNascoste();
  const g = giornoInizioPml(s.impostazioni);
  const [delta, setDelta] = useState(0);
  const p = spostaPeriodo(periodoDi(oggi(), g), delta, g);
  const mov = useMemo(() => nelPeriodo(s.movimenti, p), [s.movimenti, p.inizio]);
  const ce = useMemo(() => contoEconomico(mov, s.categorie, s.conti), [mov, s.categorie, s.conti]);
  // Contributi: nel Personale quelli che dai alla Famiglia, nella Famiglia quelli che ricevete (ordinari e straordinari).
  const cp = useMemo(() => contributiPersonali(mov), [mov]);
  const cr = useMemo(() => contributiRicevuti(mov, s.conti), [mov, s.conti]);

  // Budget del mese (P&L per mese solare: il mese del periodo).
  const macro = macroDiSpesa(s.categorie);
  const righeBudget = macro
    .map((m) => ({ nome: m, speso: ce.perMacro.get(m) ?? 0, budget: budgetVoce(s.budget, s.categorie, p.anno, 'macro', m, [p.mese]) }))
    .filter((r) => r.budget !== null || r.speso > 0)
    .sort((a, b) => (b.budget ? b.speso / b.budget : 0) - (a.budget ? a.speso / a.budget : 0));
  const budgetTotale = righeBudget.reduce((t, r) => t + (r.budget ?? 0), 0);

  const conti = s.conti.filter((c) => c.attivo && c.nelPatrimonio);
  const copertura = new Map(useCopertura().map((c) => [c.conto.id, c]));
  const credito = creditoFamiglia(s.movimenti);
  const ultimi = [...s.movimenti].filter((m) => !m.eliminato).sort((a, b) => (b.data + b.creatoIl).localeCompare(a.data + a.creatoIl)).slice(0, 5);
  const nomeCat = new Map(s.categorie.map((c) => [c.id, c.nome]));
  const nomeConto = new Map(s.conti.map((c) => [c.id, c.nome]));
  const tasso = ce.entrate >= 100 ? Math.round((ce.risparmio / ce.entrate) * 100) : null;

  const daFare: { titolo: string; sotto: string; azione: string; vai: string }[] = [];
  const proposte = useStatoDi('personale').proposte.filter((p) => p.stato === 'nuova');
  const doppioni = famiglia ? possibiliDoppioni(s.movimenti, s.impostazioni.nonDoppioni) : [];
  if (doppioni.length) daFare.push({ titolo: doppioni.length === 1 ? 'Un possibile doppione' : `${doppioni.length} possibili doppioni`, sotto: doppioni.slice(0, 2).map(([a]) => `${a.descrizione || 'Spesa'} ${euro(a.importo)}`).join(' · '), azione: 'Controlla', vai: 'doppioni' });
  if (proposte.length) daFare.push({ titolo: `${proposte.length === 1 ? 'Una spesa' : `${proposte.length} spese`} dalle email`, sotto: proposte.slice(0, 2).map((p) => `${p.mittente}${p.importo ? ` ${euro(p.importo)}` : ''}`).join(' · ') + (proposte.length > 2 ? '…' : ''), azione: 'Conferma', vai: 'proposte' });
  if (!famigliaImpostata() && !famiglia && credito > 0.004) daFare.push({ titolo: 'Spese comuni anticipate', sotto: `${euro(credito)} a tuo credito`, azione: 'Vedi', vai: 'movimenti?comuni=1' });
  if (famigliaImpostata() && famS.pronto) {
    const sv = saldoTraVoi();
    if (sv.importo > 0 && sv.importo >= sv.soglia) daFare.push({ titolo: 'Sbilancio tra voi', sotto: `${sv.da!.nome} deve ${euro(sv.importo)} a ${sv.a!.nome}`, azione: 'Vedi', vai: 'altro/regola' });
    const cg = conguagliDaRegistrare();
    if (cg.length) daFare.push({ titolo: cg[0].causale === 'conguaglio' ? 'Bonifico di conguaglio' : 'Bonifico dalla Famiglia', sotto: `${euro(Math.abs(cg[0].importo))} da registrare sul tuo conto`, azione: 'Registra', vai: 'altro/regola' });
  }
  if (s.conti.length === 0) daFare.push({ titolo: 'Aggiungi i tuoi conti', sotto: 'Conti correnti, carte, contanti', azione: 'Apri', vai: 'altro/conti' });
  if (!s.drive.collegato) daFare.push({ titolo: 'Collega Google Drive', sotto: 'Per salvare i dati e usarli su più dispositivi', azione: 'Apri', vai: 'altro/drive' });
  if (s.budget.length === 0) daFare.push({ titolo: 'Imposta il budget', sotto: 'Per macro-categoria e sottocategoria', azione: 'Apri', vai: 'altro/budget' });

  return (
    <>
      <header className={`testata${famiglia ? ' famiglia' : ''}`}>
        <div className="testata-riga">
          <SceltaContabilita />
          <div style={{ display: 'flex', marginRight: -10 }}>
            <button type="button" className="icona-btn" aria-label={nascoste ? 'Mostra le cifre' : 'Nascondi le cifre'} onClick={alternaCifre}>
              <Icona nome={nascoste ? 'occhioChiuso' : 'occhio'} size={22} />
            </button>
            <AzioniTestata info="home" />
          </div>
        </div>
        <div className="periodo" style={{ marginLeft: -12, marginTop: -6 }}>
          <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => setDelta(delta - 1)}><Icona nome="sx" size={18} /></button>
          <div className="testo"><b>{p.etichetta}</b><span>{p.intervallo}</span></div>
          <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => setDelta(delta + 1)}><Icona nome="dx" size={18} /></button>
        </div>
        <div>
          <div style={{ opacity: 0.9, fontSize: 13 }}>{famiglia ? 'Spese del mese' : 'Spese personali del mese'}</div>
          <div className="grande num">{euro(ce.spese)}</div>
          {budgetTotale > 0 ? (
            <>
              <div style={{ height: 8, background: 'rgba(255,255,255,.25)', borderRadius: 4, margin: '8px 0 6px' }}>
                <div style={{ width: `${Math.min(100, (ce.spese / budgetTotale) * 100)}%`, height: 8, background: ce.spese > budgetTotale ? '#F2994A' : '#fff', borderRadius: 4 }} />
              </div>
              <div className="num" style={{ fontSize: 13, opacity: 0.9 }}>
                {Math.round((ce.spese / budgetTotale) * 100)}% del budget di {euro(budgetTotale)} · {budgetTotale - ce.spese >= 0 ? `restano ${euro(budgetTotale - ce.spese)}` : `sforato di ${euro(ce.spese - budgetTotale)}`}
              </div>
            </>
          ) : <div style={{ fontSize: 13, opacity: 0.9 }}>Nessun budget per il mese</div>}
        </div>
        <div className="tessere tre">
          <button type="button" className="tessera" onClick={() => vai(`movimenti?filtro=entrate&g=${g}&d=${delta}`)} style={{ textAlign: 'left', border: 0, color: 'inherit', font: 'inherit' }}>
            <div className="small" style={{ opacity: 0.9 }}>Entrate</div>
            <div className="v num">{euro(ce.entrate)}</div>
            {famiglia && ce.entrate > 0 && <div className="small" style={{ opacity: 0.85 }}>contributi {euro(cr.ordinari)}{Math.abs(cr.altreEntrate) >= 0.01 ? ` · altre ${euro(cr.altreEntrate)}` : ''}</div>}
          </button>
          <button type="button" className="tessera" onClick={() => vai(`movimenti?filtro=${famiglia ? 'anticipate' : 'famiglia'}&g=${g}&d=${delta}`)} style={{ textAlign: 'left', border: 0, color: 'inherit', font: 'inherit' }}>
            <div className="small" style={{ opacity: 0.9 }}>{famiglia ? 'Pagate da voi' : 'Alla Famiglia'}</div>
            <div className="v num">{euro(famiglia ? cr.straordinari : cp.ordinari + cp.straordinari)}</div>
            {famiglia
              ? <div className="small" style={{ opacity: 0.85 }}>spese anticipate: contributi straordinari</div>
              : <div className="small num" style={{ opacity: 0.85 }}><div className="riga1">ordin. {euro(cp.ordinari)}</div><div className="riga1">straord. {euro(cp.straordinari)}</div></div>}
          </button>
          <button type="button" className="tessera" onClick={() => vai('bilancio')} style={{ textAlign: 'left', border: 0, color: 'inherit', font: 'inherit' }}>
            <div className="small" style={{ opacity: 0.9 }}>{famiglia ? 'Avanzo' : 'Risparmio'}</div>
            <div className="v num">{euro(ce.risparmio)}</div>
            <div className="small" style={{ opacity: 0.85 }}>{famiglia
              ? (ce.entrate + cr.straordinari >= 100 ? `${Math.round((ce.risparmio / (ce.entrate + cr.straordinari)) * 100)}% di entrate e contributi` : 'giroconti non ancora arrivati')
              : tasso !== null ? `${tasso}% delle entrate · obiettivo ${Math.round(s.impostazioni.obiettivoRisparmio * 100)}%` : 'stipendio non arrivato'}</div>
          </button>
        </div>
      </header>

      <main className="pagina">
        <StatoSync compatta />
        <AvvisoCopertura />
        <SpecchioSaldo />
        <ScadenzeHome />
        {daFare.length > 0 && (
          <section className="sezione">
            <h2 style={{ display: 'flex', alignItems: 'center' }}>Da fare<Info a="home/dafare" piccola /></h2>
            <div className="scheda">
              {daFare.map((d) => (
                <div className="riga" key={d.titolo}>
                  <div className="corpo"><div className="titolo">{d.titolo}</div><div className="sotto">{d.sotto}</div></div>
                  <button type="button" className="btn" onClick={() => vai(d.vai)}>{d.azione}</button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="sezione">
          <div className="sezione-titolo"><h2>Budget per macro-categoria</h2><button type="button" className="link" onClick={() => vai('budget')}>Dettaglio</button></div>
          <div className="scheda" style={{ padding: '4px 14px' }}>
            {righeBudget.length === 0 && <div className="vuoto">Nessuna spesa e nessun budget nel periodo.</div>}
            {righeBudget.map((r) => {
              const b = r.budget ?? 0;
              const st = statoBudget(r.speso, b);
              const diff = b - r.speso;
              return (
                <div className="voce-budget" key={r.nome}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                    <b style={{ fontWeight: 600 }}>{r.nome}</b>
                    <b className={`num ${b > 0 ? `${classeStato(st)}-text` : 'muted'}`}>{b > 0 ? `${Math.round((r.speso / b) * 100)}%` : 'senza budget'}</b>
                  </div>
                  {b > 0 ? <BarraBudget speso={r.speso} budget={b} stato={st} /> : <div className="barra"><i style={{ width: '100%', background: '#C9C6BE' }} /></div>}
                  <div className="small muted num">
                    {euro(r.speso)}{b > 0 ? ` di ${euro(b)} · ${diff >= 0 ? `avanzo ${euro(diff)}` : `sforato di ${euro(-diff)}`}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="sezione">
          <div className="sezione-titolo"><h2>Conti</h2><button type="button" className="link" onClick={() => vai('patrimonio?conti=1')}>Dettaglio</button></div>
          {conti.length === 0 ? (
            <div className="scheda vuoto">Nessun conto. <button type="button" className="link" onClick={() => vai('altro/conti')}>Aggiungi</button></div>
          ) : (
            <div className="striscia">
              {conti.map((c) => {
                const v = saldoConto(c, s.movimenti);
                const cop = copertura.get(c.id);
                const rischio = !!cop && (cop.netto < 0 || !!cop.primoScoperto);
                return (
                  <button type="button" className="chip-conto" key={c.id} onClick={() => vai(`movimenti?conto=${c.id}`)} aria-label={`Movimenti di ${c.nome}`}
                    style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', ...(rischio ? { borderColor: 'var(--bad-fill)', background: '#FDF1EF' } : {}) }}>
                    <div className="small muted">{c.nome}</div>
                    <div className="num" style={{ fontSize: 16, fontWeight: 700, color: v < 0 || rischio ? 'var(--bad-text)' : undefined }}>{euro(v)}</div>
                    {cop && <div className={`small num ${rischio ? 'bad-text' : 'muted'}`}>netto carte {euro(cop.netto)}</div>}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="sezione">
          <div className="sezione-titolo"><h2>Ultimi movimenti</h2><button type="button" className="link" onClick={() => vai('movimenti')}>Tutti</button></div>
          <div className="scheda">
            {ultimi.length === 0 && <div className="vuoto">Ancora nessun movimento: tocca + per inserirne uno.</div>}
            {ultimi.map((m) => {
              const d = daIso(m.data);
              const segno = m.tipo === 'entrata' ? m.importo : m.tipo === 'spesa' ? -m.importo : 0;
              return (
                <button type="button" className="riga" key={m.id} onClick={() => vai(`nuovo?id=${m.id}`)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                  <div className="corpo">
                    <div className="titolo">{m.descrizione || (m.categoriaId ? nomeCat.get(m.categoriaId) : 'Giroconto')}</div>
                    <div className="sotto">
                      {m.tipo === 'giroconto' ? (descriviGiroconto(m, (id) => nomeConto.get(id), s.patrimonio) ?? `${nomeConto.get(m.contoId) ?? '?'} → ${nomeConto.get(m.contoDestId ?? '') ?? '?'}`) : `${nomeCat.get(m.categoriaId ?? '') ?? 'Senza categoria'} · ${nomeConto.get(m.contoId) ?? '?'}`}
                      {m.comune ? ' · comune' : ''} · {d.getDate()} {MESI_BREVI[d.getMonth()]}
                    </div>
                  </div>
                  <div className={`importo num ${segno > 0 ? 'ok-text' : ''}`}>{m.tipo === 'giroconto' ? euro(m.importo) : euroSegno(segno)}</div>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </>
  );
}
