import { useMemo, useState } from 'react';
import { useContabilita, useStato } from '../data/store';
import { SceltaContabilita } from './Famiglia';
import { debitiFamiglia } from '../data/famiglia';
import { famigliaImpostata } from '../data/sync';
import {
  budgetVoce, contoEconomico, creditoFamiglia, euro, euroSegno, giornoInizioPml, macroDiSpesa, nelPeriodo, oggi,
  periodoDi, saldoConto, spostaPeriodo, statoBudget, MESI_BREVI, daIso,
} from '../data/calc';
import { BarraBudget, Icona, classeStato, vai } from '../ui/comuni';
import { StatoSync } from './Drive';
import { alternaCifre, useCifreNascoste } from '../data/privacy';
import { AvvisoCopertura, useCopertura } from './Copertura';
import { ScadenzeHome } from './ScadenzeHome';

export function Home() {
  const s = useStato();
  const famiglia = useContabilita() === 'famiglia';
  const debiti = famiglia && s.pronto ? debitiFamiglia() : [];
  const nascoste = useCifreNascoste();
  const g = giornoInizioPml(s.impostazioni);
  const [delta, setDelta] = useState(0);
  const p = spostaPeriodo(periodoDi(oggi(), g), delta, g);
  const mov = useMemo(() => nelPeriodo(s.movimenti, p), [s.movimenti, p.inizio]);
  const ce = useMemo(() => contoEconomico(mov, s.categorie), [mov, s.categorie]);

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
  if (!famiglia && credito > 0.004) daFare.push({ titolo: 'Saldo con Famiglia', sotto: `${euro(credito)} a tuo credito`, azione: 'Regola', vai: famigliaImpostata() ? 'altro/regola' : 'movimenti?comuni=1' });
  if (famiglia) for (const d of debiti) daFare.push({ titolo: `Spese anticipate da ${d.nome}`, sotto: `${euro(d.importo)} da rimborsare o lasciare come contributo`, azione: 'Regola', vai: 'altro/regola' });
  if (s.conti.length === 0) daFare.push({ titolo: 'Aggiungi i tuoi conti', sotto: 'Conti correnti, carte, contanti', azione: 'Apri', vai: 'altro/conti' });
  if (!s.drive.collegato) daFare.push({ titolo: 'Collega Google Drive', sotto: 'Per salvare i dati e usarli su più dispositivi', azione: 'Apri', vai: 'altro/drive' });
  if (s.budget.length === 0) daFare.push({ titolo: 'Imposta il budget', sotto: 'Per macro-categoria e sottocategoria', azione: 'Apri', vai: 'altro/budget' });

  return (
    <>
      <header className={`testata${famiglia ? ' famiglia' : ''}`}>
        <div className="testata-riga">
          <SceltaContabilita />
          <div className="periodo">
            <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => setDelta(delta - 1)}><Icona nome="sx" size={18} /></button>
            <div className="testo"><b>{p.etichetta}</b><span>{p.intervallo}</span></div>
            <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => setDelta(delta + 1)}><Icona nome="dx" size={18} /></button>
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="small" style={{ opacity: 0.9, fontSize: 13 }}>{famiglia ? 'Avanzo del mese (entrate − spese)' : 'Risparmio del mese (utile netto)'}</div>
            <button type="button" className="icona-btn occhio-btn" aria-label={nascoste ? 'Mostra le cifre' : 'Nascondi le cifre'} onClick={alternaCifre}>
              <Icona nome={nascoste ? 'occhioChiuso' : 'occhio'} size={22} />
            </button>
          </div>
          <div className="grande num">{euro(ce.risparmio)}</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>
            {famiglia ? `Entrate ${euro(ce.entrate)} · spese ${euro(ce.spese)}` : tasso !== null ? `${tasso}% delle entrate · obiettivo ${Math.round(s.impostazioni.obiettivoRisparmio * 100)}%` : 'Stipendio non ancora arrivato nel periodo'}
          </div>
        </div>
        <div className="tessere">
          <div className="tessera">
            <div className="small" style={{ opacity: 0.9 }}>Entrate</div>
            <div className="v num">{euro(ce.entrate)}</div>
            {ce.contributiFamiglia > 0 && <div className="small" style={{ opacity: 0.85 }}>contributi Famiglia {euro(ce.contributiFamiglia)}</div>}
          </div>
          <div className="tessera">
            <div className="small" style={{ opacity: 0.9 }}>{famiglia ? 'Spese' : 'Spese personali'}</div>
            <div className="v num">{euro(ce.spese)}</div>
            {budgetTotale > 0 && (
              <>
                <div style={{ height: 6, background: 'rgba(255,255,255,.25)', borderRadius: 3, margin: '6px 0 4px' }}>
                  <div style={{ width: `${Math.min(100, (ce.spese / budgetTotale) * 100)}%`, height: 6, background: '#F2C94C', borderRadius: 3 }} />
                </div>
                <div className="small" style={{ opacity: 0.85 }}>{Math.round((ce.spese / budgetTotale) * 100)}% di {euro(budgetTotale)} budget</div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="pagina">
        <StatoSync compatta />
        <AvvisoCopertura />
        <ScadenzeHome />
        {daFare.length > 0 && (
          <section className="sezione">
            <h2>Da fare</h2>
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
          <div className="sezione-titolo"><h2>Budget per macro-categoria</h2><button type="button" className="link" onClick={() => vai('report')}>Dettaglio</button></div>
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
          <div className="sezione-titolo"><h2>Conti</h2><button type="button" className="link" onClick={() => vai('altro/patrimonio')}>Patrimonio</button></div>
          {conti.length === 0 ? (
            <div className="scheda vuoto">Nessun conto. <button type="button" className="link" onClick={() => vai('altro/conti')}>Aggiungi</button></div>
          ) : (
            <div className="striscia">
              {conti.map((c) => {
                const v = saldoConto(c, s.movimenti);
                const cop = copertura.get(c.id);
                const rischio = !!cop && (cop.netto < 0 || !!cop.primoScoperto);
                return (
                  <div className="chip-conto" key={c.id} style={rischio ? { borderColor: 'var(--bad-fill)', background: '#FDF1EF' } : undefined}>
                    <div className="small muted">{c.nome}</div>
                    <div className="num" style={{ fontSize: 16, fontWeight: 700, color: v < 0 || rischio ? 'var(--bad-text)' : undefined }}>{euro(v)}</div>
                    {cop && <div className={`small num ${rischio ? 'bad-text' : 'muted'}`}>netto carte {euro(cop.netto)}</div>}
                  </div>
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
                      {m.tipo === 'giroconto' ? `${nomeConto.get(m.contoId) ?? '?'} → ${nomeConto.get(m.contoDestId ?? '') ?? '?'}` : `${nomeCat.get(m.categoriaId ?? '') ?? 'Senza categoria'} · ${nomeConto.get(m.contoId) ?? '?'}`}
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
