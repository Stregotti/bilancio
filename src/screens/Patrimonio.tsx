// Patrimonio: netto, composizione per classe, cuscinetti di disponibilità, posizioni con capitale e andamento.
import { useMemo, useState, type ReactNode } from 'react';
import { store, useContabilita, useStato, useStatoDi } from '../data/store';
import type { ClassePatrimonio, Movimento, PianoRate, Posizione, Ricorrente } from '../data/types';
import { contoEconomico, euro, euroVisibile, MESI_BREVI, nelPeriodo, saldoConto } from '../data/calc';
import {
  andamento, attive, COLORI_CLASSI, NOMI_CLASSI, oggiIso, piano as pianoRate, rataAl, ratePagate, residuo, riepilogo, valore, valorePrudente, type ClasseRiepilogo,
} from '../data/patrimonio';
import { INFO_PER_TITOLO } from '../data/istruzioni';
import { Icona, Info, TestataChiara, toast, useRotta, vai } from '../ui/comuni';
import { StatoConti } from './Altro';
import { annullaUltima, eseguiOperazione, realizzatoNellAnno } from '../data/operazioni';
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
      <Info a={INFO_PER_TITOLO[titolo]} />
    </header>
  );
}

/**
 * Spesa media mensile degli ultimi 12 mesi, per tradurre i cuscinetti in mesi.
 * Personale: spese personali + contributi ricorrenti alla Famiglia (le spese ricorrenti di tipo contributo, es. la quota
 * del mutuo; non i versamenti una tantum) + spese comuni anticipate − quelle poi rimborsate dalla Famiglia.
 * Famiglia: le spese della Famiglia.
 * Se i dati coprono meno di un anno, la media usa i mesi davvero coperti (almeno 1).
 */
function spesaMensile(movimenti: Movimento[], categorie: Parameters<typeof contoEconomico>[1], ricorrenti: Ricorrente[]) {
  const oggi = oggiIso();
  const dom = new Date(); dom.setDate(dom.getDate() + 1);
  const fine = dom.toISOString().slice(0, 10); // fine esclusa: conto anche i movimenti di oggi
  const d = new Date(); d.setFullYear(d.getFullYear() - 1);
  const inizio = d.toISOString().slice(0, 10);
  const ms = nelPeriodo(movimenti, { inizio, fine });
  const ce = contoEconomico(ms, categorie);
  const contrRic = ricorrenti.filter((r) => r.tipo === 'giroconto' && (r.causale ?? 'contributo_famiglia') === 'contributo_famiglia');
  const ricorrente = (m: Movimento) => m.id.startsWith('ric-') || contrRic.some((r) => Math.abs(r.importo - m.importo) < 1);
  let contributi = 0, anticipate = 0, rimborsi = 0;
  for (const m of ms) {
    if (m.tipo === 'giroconto' && m.causale === 'contributo_famiglia' && ricorrente(m)) contributi += m.importo;
    else if (m.tipo === 'spesa' && m.comune) {
      const v = m.importo * (m.quotaComune ?? 1);
      anticipate += v;
      if (m.statoComune === 'rimborsata') rimborsi += v;
    } else if (m.tipo === 'giroconto' && !m.contoId && m.causale === 'rimborso_componente') rimborsi += m.importo;
  }
  const primo = movimenti.filter((m) => !m.eliminato && m.tipo === 'spesa' && m.data >= inizio).reduce((x, m) => (m.data < x ? m.data : x), oggi);
  const mesi = Math.min(12, Math.max(1, (Date.parse(oggi) - Date.parse(primo)) / (30.44 * 86400000)));
  const voci = { spese: ce.spese / mesi, contributi: contributi / mesi, anticipate: anticipate / mesi, rimborsi: rimborsi / mesi };
  return { ...voci, totale: voci.spese + voci.contributi + voci.anticipate - voci.rimborsi, mesi };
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
  const mensile = useMemo(() => spesaMensile(s.movimenti, s.categorie, s.ricorrenti), [s.movimenti, s.categorie, s.ricorrenti]);
  const [calcolo, setCalcolo] = useState(false);
  const mesi = (v: number) => (mensile.totale > 0 ? `${(v / mensile.totale).toFixed(1).replace('.', ',')} mesi di spese` : '');
  const pos = attive(s.patrimonio);
  const vecchie = pos.filter((p) => p.classe !== 'debito' && giorniDa(p.dataValore) > 92);
  const gruppi: { titolo: string; classi: ClassePatrimonio[] }[] = [
    { titolo: 'Investimenti', classi: ['investimenti'] }, { titolo: 'Start-up', classi: ['startup'] },
    { titolo: 'Previdenza', classi: ['previdenza'] }, { titolo: 'Immobiliare', classi: ['immobiliare', 'debito'] }, { titolo: 'Altro', classi: ['altro'] },
  ];
  const chiusePos = s.patrimonio.filter((p) => !p.eliminato && p.chiusa);
  const contiAttivi = s.conti.filter((c) => c.attivo && c.nelPatrimonio).map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, membro: c.membro, v: saldoConto(c, s.movimenti) }));
  const gruppiConti = [
    { titolo: 'Conti correnti', conti: contiAttivi.filter((c) => !c.membro && (c.tipo === 'cc' || c.tipo === 'temporaneo')) },
    { titolo: 'Conti deposito', conti: contiAttivi.filter((c) => !c.membro && c.tipo === 'deposito') },
    { titolo: 'Contanti', conti: contiAttivi.filter((c) => !c.membro && c.tipo === 'contanti') },
    { titolo: 'Carte di credito', conti: contiAttivi.filter((c) => !c.membro && c.tipo === 'carta') },
    { titolo: 'Spese anticipate dai componenti', conti: contiAttivi.filter((c) => c.membro) },
  ].filter((g) => g.conti.length > 0).map((g) => ({ ...g, conti: [...g.conti].sort((a, b) => alfa(a.nome, b.nome)), tot: g.conti.reduce((t, c) => t + c.v, 0) }));
  const totConti = gruppiConti.reduce((t, g) => t + g.tot, 0) + (contab === 'personale' ? r.perClasse.famiglia : 0);

  return (
    <>
      <main className="pagina">
        <ComposizionePatrimonio />

        <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <b style={{ fontSize: 14, display: 'flex', alignItems: 'center' }}>Quanto puoi usare<Info a="patrimonio/usare" piccola /></b>
          {[['Liquidità di emergenza', r.liquidita, 'conti correnti e contanti, meno le carte'], ['Disponibilità', r.disponibilita, '+ conti deposito e investimenti svincolabili']].map(([t, v, sotto]) => (
            <div key={t as string}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{t}</span><b className="num">{euro(v as number)}</b></div>
              <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{sotto}</span><span>{mesi(v as number)}</span></div>
            </div>
          ))}
          {mensile.totale > 0 && (
            <>
              <button type="button" className="link-btn small" aria-expanded={calcolo} onClick={() => setCalcolo(!calcolo)}
                style={{ display: 'flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 44, padding: 0, fontSize: 13 }}>
                <span style={{ display: 'inline-flex', transform: calcolo ? 'rotate(180deg)' : undefined }}><Icona nome="giu" size={14} /></span> Come si calcolano i mesi
              </button>
              {calcolo && (
                <div className="small muted" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 16, rowGap: 2, paddingLeft: 12, borderLeft: '2px solid var(--line)' }}>
                  <span style={{ gridColumn: '1 / -1', marginBottom: 2 }}>Importo diviso la spesa media al mese ({mensile.mesi >= 11.9 ? 'ultimi 12 mesi' : `${Math.round(mensile.mesi)} ${Math.round(mensile.mesi) === 1 ? 'mese' : 'mesi'} di dati`}):</span>
                  {contab === 'personale' ? <>
                    <span>Spese personali</span><span className="num" style={{ textAlign: 'right' }}>{euro(mensile.spese)}</span>
                    <span>+ Contributi ricorrenti alla Famiglia</span><span className="num" style={{ textAlign: 'right' }}>{euro(mensile.contributi)}</span>
                    <span>+ Spese comuni anticipate</span><span className="num" style={{ textAlign: 'right' }}>{euro(mensile.anticipate)}</span>
                    <span>− Rimborsate dalla Famiglia</span><span className="num" style={{ textAlign: 'right' }}>{euro(mensile.rimborsi)}</span>
                  </> : <><span>Spese della Famiglia</span><span className="num" style={{ textAlign: 'right' }}>{euro(mensile.spese)}</span></>}
                  <b>= al mese</b><b className="num" style={{ textAlign: 'right' }}>{euro(mensile.totale)}</b>
                  {contab === 'personale' && <span style={{ gridColumn: '1 / -1', marginTop: 4 }}>I versamenti una tantum (es. dalla tredicesima) non contano: sono risparmio, non spesa.</span>}
                </div>
              )}
            </>
          )}
          {contab === 'famiglia' && r.vincolato > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, borderTop: '1px solid var(--line-soft)', paddingTop: 8 }}><span>Vincolato ({[...new Set(pos.filter((p) => p.vincolataPer).map((p) => p.vincolataPer))].join(', ')})</span><b className="num">{euro(r.vincolato)}</b></div>}
          {contab === 'personale' && r.perClasse.famiglia !== 0 && <p className="small muted" style={{ margin: 0 }}>La quota Famiglia ({membri ? Math.round(100 / membri) : 0}%) è il patrimonio netto della Famiglia senza i fondi vincolati: le posizioni della Famiglia non sono mai anche qui.</p>}
        </section>

        <ProssimeScadenze pos={pos} />

        {vecchie.length > 0 && <div className="avviso-famiglia small">{vecchie.length} posizion{vecchie.length === 1 ? 'e' : 'i'} non aggiornat{vecchie.length === 1 ? 'a' : 'e'} da più di 3 mesi: {vecchie.slice(0, 4).map((p) => p.nome).join(', ')}{vecchie.length > 4 ? '…' : ''}.</div>}

        <div className="due">
          <button type="button" className="btn" onClick={() => vai('altro/valori')}>Aggiorna da file</button>
          <button type="button" className="btn" onClick={() => vai('altro/posizione')}>Nuova posizione</button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -6 }}><Info a="patrimonio/aggiorna" piccola etichetta="Istruzioni: aggiorna valori" /></div>

        <section className="sezione" style={{ gap: 6 }}>
          <div className="sezione-titolo"><h2 style={{ display: 'flex', alignItems: 'center' }}>Liquidità e conti<Info a="patrimonio/conti" piccola /></h2><span className="small num">{euro(totConti)}</span></div>
          <div className="scheda">
            {gruppiConti.map((g) => (
              <Gruppo key={g.titolo} titolo={g.titolo} sotto={g.conti.length === 1 ? g.conti[0].nome : `${g.conti.length} conti`} valore={g.tot}>
                {g.conti.map((c) => (
                  <button type="button" key={c.id} className="riga" onClick={vaiConti} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left' }}>
                    <div className="corpo"><div className="titolo">{c.nome}</div></div><div className="importo num">{euro(c.v)}</div>
                  </button>
                ))}
              </Gruppo>
            ))}
            {contab === 'personale' && r.perClasse.famiglia !== 0 && <div className="riga"><span style={{ width: 16 }} /><div className="corpo"><div className="titolo">Quota Famiglia</div><div className="sotto">Patrimonio netto della Famiglia, senza i fondi vincolati</div></div><div className="importo num">{euro(r.perClasse.famiglia)}</div></div>}
          </div>
        </section>

        {gruppi.map((g) => {
          const lista = pos.filter((p) => g.classi.includes(p.classe) && !p.vincolataPer).sort((a, b) => (a.classe === 'debito' ? 1 : 0) - (b.classe === 'debito' ? 1 : 0) || (a.ordine ?? 0) - (b.ordine ?? 0) || valore(b) - valore(a));
          if (!lista.length) return null;
          const tot = lista.reduce((t, p) => t + valorePrudente(p), 0);
          const cap = lista.filter((p) => p.capitale !== undefined && p.classe !== 'debito').reduce((t, p) => t + (p.capitale ?? 0), 0);
          const val = lista.filter((p) => p.capitale !== undefined && p.classe !== 'debito').reduce((t, p) => t + valore(p), 0);
          const sottogruppi = g.titolo === 'Investimenti' ? perTipo(lista) : g.titolo === 'Start-up' ? perStato(lista) : null;
          return (
            <section key={g.titolo} className="sezione" style={{ gap: 6 }}>
              <div className="sezione-titolo"><h2 style={{ display: 'flex', alignItems: 'center' }}>{g.titolo}<Info a={({ Investimenti: 'patrimonio/investimenti', 'Start-up': 'patrimonio/startup', Previdenza: 'patrimonio/previdenza', Immobiliare: 'patrimonio/previdenza' } as Record<string, string>)[g.titolo] ?? (g.classi.includes('debito') ? 'patrimonio/debiti' : undefined)} piccola /></h2><span className="small num">{euro(tot)}{cap > 0 && g.titolo !== 'Immobiliare' ? ` · ${val - cap >= 0 ? '+' : '−'}${euro(Math.abs(val - cap))}` : ''}</span></div>
              <div className="scheda">
                {sottogruppi
                  ? sottogruppi.map((sg) => {
                    const tSg = sg.pos.reduce((t, p) => t + valorePrudente(p), 0);
                    const capSg = sg.pos.filter((p) => p.capitale !== undefined).reduce((t, p) => t + (p.capitale ?? 0), 0);
                    const valSg = sg.pos.filter((p) => p.capitale !== undefined).reduce((t, p) => t + valore(p), 0);
                    const conta = `${sg.pos.length} ${g.titolo === 'Start-up' ? 'start-up' : sg.pos.length === 1 ? 'posizione' : 'posizioni'}`;
                    const sotto = g.titolo === 'Start-up' ? `${conta}${capSg > 0 ? ` · investito ${euro(capSg)}` : ''}` : conta;
                    return (
                      <Gruppo key={sg.nome} titolo={sg.nome} sotto={sotto} valore={tSg} delta={g.titolo === 'Investimenti' && capSg > 0 ? valSg - capSg : null}>
                        {sg.pos.map((p) => <RigaPosizione key={p.id} p={p} />)}
                      </Gruppo>
                    );
                  })
                  : lista.map((p) => <RigaPosizione key={p.id} p={p} />)}
              </div>
              {(g.titolo === 'Investimenti' || g.titolo === 'Start-up') && (() => {
                const real = realizzatoNellAnno(s.patrimonio, new Date().getFullYear(), g.classi);
                return real !== 0 ? <p className="small muted" style={{ margin: 0 }}>Realizzato nel {new Date().getFullYear()} (vendite e chiusure): <b className={real >= 0 ? 'ok-text' : 'bad-text'}>{real >= 0 ? '+' : '−'}{euro(Math.abs(real))}</b></p> : null;
              })()}
              {g.titolo === 'Start-up' && r.possibileRecupero > 0 && <p className="small muted" style={{ margin: 0 }}>Le start-up compromesse non contano nel patrimonio: possibile recupero stimato {euro(r.possibileRecupero)}.</p>}
            </section>
          );
        })}

        {(() => {
          // Vincolato per i figli: una sezione a parte, con una sotto-sezione per ciascun figlio.
          const vinc = pos.filter((p) => p.vincolataPer);
          if (!vinc.length) return null;
          const perChi = [...new Set(vinc.map((p) => p.vincolataPer!.trim()))].sort((x, y) => x.localeCompare(y, 'it'));
          const tot = vinc.reduce((t, p) => t + valorePrudente(p), 0);
          return (
            <section className="sezione" style={{ gap: 6 }}>
              <div className="sezione-titolo"><h2 style={{ display: 'flex', alignItems: 'center' }}>Vincolato per i figli<Info a="patrimonio/vincolato" piccola /></h2><span className="small num">{euro(tot)}</span></div>
              <div className="scheda" style={{ borderLeft: '4px solid var(--famiglia)' }}>
                {perChi.map((chi) => {
                  const lista = vinc.filter((p) => p.vincolataPer!.trim() === chi).sort((a, b) => alfa(a.nome, b.nome));
                  const capitale = lista.filter((p) => p.capitale !== undefined).reduce((t, p) => t + (p.capitale ?? 0), 0);
                  const val = lista.filter((p) => p.capitale !== undefined).reduce((t, p) => t + valore(p), 0);
                  return (
                    <Gruppo key={chi} titolo={chi} sotto={`${lista.length} ${lista.length === 1 ? 'posizione' : 'posizioni'} · ${[...new Set(lista.map((p) => NOMI_CLASSI[p.classe as ClasseRiepilogo] ?? p.classe))].join(', ')}`}
                      valore={lista.reduce((t, p) => t + valorePrudente(p), 0)} delta={capitale > 0 ? val - capitale : null}>
                      {lista.map((p) => <RigaPosizione key={p.id} p={p} />)}
                    </Gruppo>
                  );
                })}
              </div>
              <p className="small muted" style={{ margin: 0 }}>Non disponibili per la Famiglia: esclusi da «Quanto puoi usare» e dalle quote personali.</p>
            </section>
          );
        })()}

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

const alfa = (a: string, b: string) => a.localeCompare(b, 'it', { sensitivity: 'base', numeric: true });

/** Nome del tipo di investimento con maiuscole coerenti (sigle brevi tutte maiuscole: ETF, ETC). */
function nomeTipo(t?: string): string {
  const x = (t ?? '').trim();
  if (!x) return '';
  if (/^[a-z]{2,4}$/i.test(x) && !/^(oro|fondi?|bond)$/i.test(x)) return x.toUpperCase();
  return x.charAt(0).toUpperCase() + x.slice(1);
}

/** Investimenti per tipologia, in ordine alfabetico (senza tipo in fondo); dentro, voci in ordine alfabetico. */
function perTipo(lista: Posizione[]): { nome: string; pos: Posizione[] }[] {
  const m = new Map<string, { nome: string; pos: Posizione[] }>();
  for (const p of lista) {
    const n = nomeTipo(p.tipo) || 'Senza tipologia';
    const k = n.toLowerCase();
    if (!m.has(k)) m.set(k, { nome: n, pos: [] });
    m.get(k)!.pos.push(p);
  }
  return [...m.values()].map((g) => ({ ...g, pos: g.pos.sort((a, b) => alfa(a.nome, b.nome)) }))
    .sort((a, b) => (a.nome === 'Senza tipologia' ? 1 : 0) - (b.nome === 'Senza tipologia' ? 1 : 0) || alfa(a.nome, b.nome));
}

/** Start-up per stato (viva, in osservazione, compromessa); dentro, in ordine alfabetico. */
function perStato(lista: Posizione[]): { nome: string; pos: Posizione[] }[] {
  const ordine = [['viva', 'Viva'], ['osservazione', 'In osservazione'], ['compromessa', 'Compromessa'], ['', 'Senza stato']] as const;
  return ordine.map(([k, nome]) => ({ nome, pos: lista.filter((p) => (p.statoStartup ?? '') === k).sort((a, b) => alfa(a.nome, b.nome)) }))
    .filter((g) => g.pos.length > 0);
}

/** Riga di sintesi: tocca per vedere il dettaglio. */
function Gruppo({ titolo, sotto, valore: v, delta = null, children }: { titolo: string; sotto?: string; valore: number; delta?: number | null; children: ReactNode }) {
  const [aperto, setAperto] = useState(false);
  return (
    <div style={{ borderBottom: '1px solid var(--line-soft)' }}>
      <button type="button" className="riga" aria-expanded={aperto} onClick={() => setAperto(!aperto)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }}>
        <span className="muted" style={{ display: 'flex', transform: aperto ? 'rotate(90deg)' : undefined, transition: 'transform .15s' }}><Icona nome="dx" size={16} /></span>
        <div className="corpo"><div className="titolo">{titolo}</div>{sotto && <div className="sotto">{sotto}</div>}</div>
        <div style={{ textAlign: 'right' }}>
          <div className={`importo num ${v < 0 ? 'bad-text' : ''}`}>{euro(v)}</div>
          {delta !== null && Math.abs(delta) >= 0.5 && <div className={`small num ${delta >= 0 ? 'ok-text' : 'bad-text'}`}>{delta >= 0 ? '+' : '−'}{euro(Math.abs(delta))}</div>}
        </div>
      </button>
      {aperto && <div style={{ background: '#FAF9F6', paddingLeft: 14, borderTop: '1px solid var(--line-soft)' }}>{children}</div>}
    </div>
  );
}

function RigaPosizione({ p }: { p: Posizione }) {
  const a = andamento(p);
  const v = valore(p);
  const sotto = [
    p.classe === 'startup' && p.statoStartup && p.chiusa ? STATI[p.statoStartup] : '',
    p.classe === 'debito' && p.piano ? `${pianoRate(p.piano).filter((x) => x.data > oggiIso()).length} rate da ${euro(pianoRate(p.piano).find((x) => x.data > oggiIso())?.rata ?? rataAl(p.piano), true)}` : '',
    p.classe === 'investimenti' && !p.chiusa ? '' : p.tipo,
    p.scadenza && !p.chiusa ? `scade ${p.scadenza.slice(5, 7)}/${p.scadenza.slice(0, 4)}${p.rendimento !== undefined ? ` · ${String(p.rendimento).replace('.', ',')}%` : ''}` : '',
    p.piattaforma, p.vincolataPer ? `vincolato per ${p.vincolataPer}` : '',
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
/** Titoli con scadenza nei prossimi 12 mesi e rendimento medio (ponderato sul valore) dei titoli a reddito fisso. */
function ProssimeScadenze({ pos }: { pos: Posizione[] }) {
  const s = useStato();
  const oggi = oggiIso();
  const tra12 = `${Number(oggi.slice(0, 4)) + 1}${oggi.slice(4)}`;
  const titoli = pos.filter((p) => !p.chiusa && !p.eliminato && p.scadenza);
  if (!titoli.length) return null;
  const prossime = titoli.filter((p) => p.scadenza! <= tra12).sort((a, b) => a.scadenza!.localeCompare(b.scadenza!));
  const conR = titoli.filter((p) => p.rendimento !== undefined && valore(p) > 0);
  const tot = conR.reduce((t, p) => t + valore(p), 0);
  const medio = tot > 0 ? conR.reduce((t, p) => t + valore(p) * p.rendimento!, 0) / tot : null;
  const nomeConto = (id?: string) => s.conti.find((c) => c.id === id)?.nome;
  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b style={{ fontSize: 14, display: 'flex', alignItems: 'center' }}>Titoli a scadenza<Info a="patrimonio/scadenze" piccola /></b>
      {medio !== null && <div className="small muted">Rendimento medio {medio.toFixed(2).replace('.', ',')}% su {euro(tot)} ({conR.length} {conR.length === 1 ? 'titolo' : 'titoli'})</div>}
      {prossime.length === 0 ? <div className="small muted">Nessuna scadenza nei prossimi 12 mesi.</div> : prossime.map((p) => (
        <button type="button" key={p.id} className="riga" onClick={() => vai(`altro/posizione?id=${p.id}`)} style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line-soft)', textAlign: 'left', padding: '8px 0' }}>
          <div className="corpo"><div className="titolo">{p.nome}</div><div className="sotto">scade il {dataBreve(p.scadenza!)}{p.rendimento !== undefined ? ` · ${String(p.rendimento).replace('.', ',')}%` : ''}{nomeConto(p.contoRimborsoId) ? ` · rimborso su ${nomeConto(p.contoRimborsoId)}` : ''}</div></div>
          <div className="importo num">{euro(valore(p))}</div>
        </button>
      ))}
    </section>
  );
}

/** Titoli a reddito fisso: scadenza, rendimento, tipo di tasso, cedola e conto su cui arriva il rimborso. */
const REDDITO_FISSO = /obbligaz|titol|btp|bot\b|cct|ctz|buon|bfp|deposito|certificat|bond/i;
function RedditoFisso({ p, set, conti }: { p: Partial<Posizione>; set: (x: Partial<Posizione>) => void; conti: { id: string; nome: string }[] }) {
  const [aperta, setAperta] = useState(!!p.scadenza || p.rendimento !== undefined || REDDITO_FISSO.test(`${p.tipo ?? ''} ${p.nome ?? ''}`));
  const [rend, setRend] = useState(p.rendimento !== undefined ? String(p.rendimento).replace('.', ',') : '');
  if (!aperta) return <button type="button" className="link small" style={{ alignSelf: 'flex-start', minHeight: 44 }} onClick={() => setAperta(true)}>+ Scadenza e rendimento (obbligazioni, titoli di Stato, buoni)</button>;
  return (
    <div className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b style={{ fontSize: 14 }}>Scadenza e rendimento</b>
      <div className="due">
        <label className="campo">Scadenza<input type="date" value={p.scadenza ?? ''} onChange={(e) => set({ scadenza: e.target.value || undefined })} /></label>
        <label className="campo">Rendimento annuo lordo %<input inputMode="decimal" value={rend} placeholder="es. 3,25" onChange={(e) => setRend(e.target.value)} onBlur={() => { const v = rend.trim() === '' ? undefined : Number(rend.replace(',', '.')); set({ rendimento: v !== undefined && Number.isFinite(v) ? v : undefined }); }} /></label>
      </div>
      <div className="due">
        <label className="campo">Tasso
          <select value={p.tassoTipo ?? ''} onChange={(e) => set({ tassoTipo: (e.target.value || undefined) as Posizione['tassoTipo'] })}>
            <option value="">—</option><option value="fisso">Fisso</option><option value="variabile">Variabile</option>
          </select>
        </label>
        <label className="campo">Cedola
          <select value={p.cedola ?? ''} onChange={(e) => set({ cedola: (e.target.value || undefined) as Posizione['cedola'] })}>
            <option value="">—</option>{(['annuale', 'semestrale', 'trimestrale', 'mensile', 'a scadenza'] as const).map((c) => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
          </select>
        </label>
      </div>
      <label className="campo">Alla scadenza il rimborso arriva su
        <select value={p.contoRimborsoId ?? ''} onChange={(e) => set({ contoRimborsoId: e.target.value || undefined })}>
          <option value="">nessun conto (non previsto nel Cash Flow)</option>
          {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      {p.scadenza && p.contoRimborsoId && <div className="small muted">Nel Cash Flow del mese di scadenza è previsto un disinvestimento pari all'ultimo valore ({euro(p.valore ?? p.capitale ?? 0)}). Quando arriva, registralo con «Vendi» (vendita totale) su quel conto.</div>}
    </div>
  );
}

export function SchedaPosizione() {
  const s = useStato();
  const { parametri } = useRotta();
  const id = parametri.get('id');
  const es = id ? s.patrimonio.find((p) => p.id === id) : undefined;
  const [p, setP] = useState<Partial<Posizione>>(es ?? { classe: 'investimenti', svincolabile: true });
  const [nuovoValore, setNuovoValore] = useState('');
  const [dataValore, setDataValore] = useState(oggiIso());
  const [contoAcquisto, setContoAcquisto] = useState(''); // nuova posizione: il capitale esce da questo conto
  const contiOperazioni = s.conti.filter((c) => c.attivo && !c.membro && c.tipo !== 'carta');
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
    // Nuova posizione pagata da un conto: il capitale diventa un acquisto (esce dal conto).
    if (!es && contoAcquisto && (pos.capitale ?? 0) > 0) {
      const importo = pos.capitale!;
      await eseguiOperazione(store, { ...pos, capitale: 0, valore: 0, storico: [] }, { tipo: 'acquisto', data: dataValore, importo, contoId: contoAcquisto });
      toast(`Posizione salvata · ${euro(importo)} usciti dal conto`);
      indietro();
      return;
    }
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
        <Info a={es?.classe === 'startup' ? 'patrimonio/startup' : es?.classe === 'debito' ? 'patrimonio/debiti' : 'patrimonio/netto'} />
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
          <label className="campo">Tipo<input list="tipi-investimento" value={p.tipo ?? ''} onChange={(e) => set({ tipo: e.target.value || undefined })} placeholder="Es. ETF, Azioni" />
            <datalist id="tipi-investimento">{['Azioni', 'Certificati', 'ETF', 'Fondi', 'Gestione patrimoniale', 'Obbligazioni', 'Polizze', 'Titoli di Stato'].map((t) => <option key={t} value={t} />)}</datalist></label>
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
                {(() => {
                  const righe = pianoRate(piano), pagate = righe.filter((x) => x.data <= oggiIso()).length, prossima = righe[pagate];
                  return <>Debito residuo oggi: <b>{euroVisibile(residuo(piano), true)}</b> · rate pagate {pagate} di {righe.length}
                    {prossima ? <> · prossima rata {dataBreve(prossima.data)}: {euroVisibile(prossima.rata, true)} ({euroVisibile(prossima.capitale, true)} capitale + {euroVisibile(prossima.interessi, true)} interessi)</> : null}
                    {(piano.estinzioni ?? []).length > 0 && <> · {piano.estinzioni!.length === 1 ? '1 estinzione parziale' : `${piano.estinzioni!.length} estinzioni parziali`}, ultima fine mutuo {dataBreve(righe[righe.length - 1]?.data ?? '')}</>}</>;
                })()}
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
              <label className="campo">Capitale investito{es && (es.operazioni?.length ?? 0) > 0 ? ' (lo aggiornano le operazioni)' : ' (resta fisso)'}<input inputMode="decimal" value={p.capitale ?? ''} onChange={(e) => set({ capitale: num(e.target.value) })} /></label>
            )}
            {!es && p.classe !== 'previdenza' && (
              <label className="campo">Pagata dal conto
                <select value={contoAcquisto} onChange={(e) => setContoAcquisto(e.target.value)}>
                  <option value="">Nessuno (posizione che avevo già)</option>
                  {contiOperazioni.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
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
            {p.classe === 'investimenti' && <RedditoFisso p={p} set={set} conti={contiOperazioni} />}
            <label className="campo">Vincolata per (es. un figlio)<input value={p.vincolataPer ?? ''} onChange={(e) => set({ vincolataPer: e.target.value || undefined })} placeholder="Lascia vuoto se non è vincolata" /></label>
            <div className="due">
              <label className="campo">ISIN<input value={p.isin ?? ''} onChange={(e) => set({ isin: e.target.value.trim().toUpperCase() || undefined })} /></label>
              <label className="campo">Nome nel file<input value={p.rifImport ?? ''} onChange={(e) => set({ rifImport: e.target.value || undefined })} placeholder="Per i CSV" /></label>
            </div>
          </>
        )}
        {es && !debito && es.classe !== 'previdenza' && <Operazioni pos={es} conti={contiOperazioni} />}
        {es && debito && <EstinzioneParziale pos={es} conti={contiOperazioni} />}
        <button type="button" className="interruttore" aria-pressed={!!p.chiusa} onClick={() => set({ chiusa: !p.chiusa, dataChiusura: p.chiusa ? undefined : oggiIso() })}><span className="traccia" />Chiusa senza movimento sul conto (es. scaduta)</button>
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

// ---------- Operazioni collegate ai conti: versa/compra, vendi, azzera ----------
function Operazioni({ pos, conti }: { pos: Posizione; conti: { id: string; nome: string }[] }) {
  const [tipo, setTipo] = useState<'acquisto' | 'vendita' | 'azzeramento' | null>(null);
  const [importo, setImporto] = useState('');
  const [data, setData] = useState(oggiIso());
  const [contoId, setContoId] = useState(conti[0]?.id ?? '');
  const [totale, setTotale] = useState(false);
  const v = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
  const ops = pos.operazioni ?? [];
  const nomeConto = (id?: string) => conti.find((c) => c.id === id)?.nome ?? '';

  async function registra() {
    if (tipo !== 'azzeramento' && v <= 0) return toast("Scrivi l'importo");
    if (tipo !== 'azzeramento' && !contoId) return toast('Scegli il conto');
    const testo = tipo === 'acquisto' ? `Escono ${euro(v)} da ${nomeConto(contoId)} e la posizione sale di ${euro(v)}.`
      : tipo === 'vendita' ? `Entrano ${euro(v)} su ${nomeConto(contoId)}${totale ? ' e la posizione si chiude' : ' e la posizione scende in proporzione'}.`
      : `La posizione va a zero e si chiude: perdita di ${euro(pos.capitale ?? 0)} (nessun movimento sul conto).`;
    if (!confirm(testo)) return;
    await eseguiOperazione(store, pos, { tipo: tipo!, data, importo: tipo === 'azzeramento' ? 0 : v, contoId: tipo === 'azzeramento' ? undefined : contoId, totale });
    toast('Operazione registrata');
    setTipo(null); setImporto(''); setTotale(false);
    vai('patrimonio');
  }

  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center' }}>Operazioni<Info a="patrimonio/operazioni" piccola /></b>
      <div className="segmenti" role="group" aria-label="Operazione">
        <button type="button" aria-pressed={tipo === 'acquisto'} onClick={() => setTipo('acquisto')}>Versa / compra</button>
        <button type="button" aria-pressed={tipo === 'vendita'} onClick={() => setTipo('vendita')}>Vendi</button>
        <button type="button" aria-pressed={tipo === 'azzeramento'} onClick={() => setTipo('azzeramento')}>Fallita</button>
      </div>
      {tipo && tipo !== 'azzeramento' && (
        <>
          <div className="due">
            <label className="campo">{tipo === 'acquisto' ? 'Importo pagato' : 'Importo incassato netto'}<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} placeholder="0,00" /></label>
            <label className="campo">Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
          </div>
          <label className="campo">{tipo === 'acquisto' ? 'Dal conto' : 'Sul conto'}
            <select value={contoId} onChange={(e) => setContoId(e.target.value)}>
              <option value="">Scegli…</option>
              {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          {tipo === 'vendita' && <button type="button" className="interruttore" aria-pressed={totale} onClick={() => setTotale(!totale)}><span className="traccia" />Vendo tutto (chiudi la posizione)</button>}
          {tipo === 'vendita' && !totale && (pos.valore ?? 0) > 0 && v > 0 && <div className="small muted">Vendi circa il {Math.min(100, Math.round((v / (pos.valore ?? 1)) * 100))}% del valore attuale ({euro(pos.valore ?? 0)}): aggiorna prima il valore se è cambiato.</div>}
        </>
      )}
      {tipo === 'azzeramento' && <div className="small muted">Per un fallimento: la posizione va a zero e si chiude, il capitale ({euro(pos.capitale ?? 0)}) resta come perdita nel Patrimonio.</div>}
      {tipo && <button type="button" className="btn pieno" onClick={registra}>Registra operazione</button>}
      {ops.length > 0 && (
        <div className="small" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[...ops].reverse().slice(0, 8).map((o, i) => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>{dataBreve(o.data)} · {o.tipo === 'acquisto' ? 'Versamento' : o.tipo === 'vendita' ? 'Vendita' : 'Azzerata'}{o.contoId ? ` · ${nomeConto(o.contoId)}` : ''}</span>
              <span className="num">{o.tipo === 'azzeramento' ? '' : euro(o.importo)}{o.realizzato !== undefined ? <b className={o.realizzato >= 0 ? ' ok-text' : ' bad-text'}> {o.realizzato >= 0 ? '+' : '−'}{euro(Math.abs(o.realizzato))}</b> : null}
                {i === 0 && <button type="button" className="link" style={{ marginLeft: 6, minHeight: 32 }} onClick={async () => { if (confirm("Annullare l'ultima operazione? Torna ai valori di prima e il movimento sul conto viene eliminato.")) { await annullaUltima(store, pos); toast('Operazione annullata'); vai('patrimonio'); } }}>annulla</button>}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------- Estinzione parziale di un debito (mutuo) ----------
function EstinzioneParziale({ pos, conti }: { pos: Posizione; conti: { id: string; nome: string }[] }) {
  const s = useStato();
  const [aperta, setAperta] = useState(false);
  const [importo, setImporto] = useState('');
  const [data, setData] = useState(oggiIso());
  const [contoId, setContoId] = useState(conti[0]?.id ?? '');
  const [riduce, setRiduce] = useState<'rata' | 'durata'>('rata');
  const v = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
  const ops = (pos.operazioni ?? []).filter((o) => o.tipo === 'estinzione');
  const nomeConto = (id?: string) => conti.find((c) => c.id === id)?.nome ?? '';
  // Anteprima del piano dopo l'estinzione.
  const dopo = pos.piano && v > 0 ? { ...pos.piano, estinzioni: [...(pos.piano.estinzioni ?? []), { data, importo: v, riduce }] } : undefined;
  const rataPrima = pos.piano ? pianoRate(pos.piano).find((x) => x.data > data)?.rata ?? rataAl(pos.piano, data) : 0;
  const rataDopo = dopo ? pianoRate(dopo).find((x) => x.data > data)?.rata ?? 0 : 0;
  const fineDopo = dopo ? pianoRate(dopo).slice(-1)[0]?.data : undefined;
  // La spesa ricorrente della rata (stessa categoria e importo della rata in vigore): si può aggiornare insieme.
  const ricorrente = pos.categoriaRataId ? s.ricorrenti.find((r) => r.attiva && r.tipo === 'spesa' && r.categoriaId === pos.categoriaRataId && Math.abs(r.importo - rataPrima) < 1) : undefined;
  const [aggiornaRic, setAggiornaRic] = useState(true);

  async function registra() {
    if (v <= 0) return toast("Scrivi l'importo");
    if (!contoId) return toast('Scegli il conto');
    const resto = residuo(pos.piano ?? { importo: pos.valore ?? 0, tassoAnnuo: 0, numeroRate: 0, rata: 0, primaRata: data }, data);
    if (pos.piano && v > resto + 0.01) return toast(`Il debito residuo al ${dataBreve(data)} è ${euro(resto)}`);
    const testo = `Escono ${euro(v)} da ${nomeConto(contoId)} e il debito scende di ${euro(v)}. Non è una spesa: nel Cash Flow va in «Estinzioni anticipate».`
      + (pos.piano && riduce === 'rata' ? ` Nuova rata: ${euro(rataDopo)}.` : pos.piano ? ` La rata resta ${euro(rataPrima)}, il mutuo finisce il ${dataBreve(fineDopo ?? '')}.` : '');
    if (!confirm(testo)) return;
    await eseguiOperazione(store, pos, { tipo: 'estinzione', data, importo: v, contoId, riduce });
    if (ricorrente && aggiornaRic && riduce === 'rata' && Math.abs(rataDopo - ricorrente.importo) >= 0.01) await store.salvaRicorrente({ ...ricorrente, importo: rataDopo });
    toast('Estinzione registrata');
    setAperta(false); setImporto('');
    vai('patrimonio');
  }

  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center' }}>Estinzione parziale<Info a="patrimonio/estinzione" piccola /></b>
      {!aperta ? <button type="button" className="btn bordo" onClick={() => setAperta(true)}>Registra un rimborso anticipato</button> : (
        <>
          <div className="due">
            <label className="campo">Importo rimborsato<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} placeholder="0,00" /></label>
            <label className="campo">Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
          </div>
          <label className="campo">Dal conto
            <select value={contoId} onChange={(e) => setContoId(e.target.value)}>
              <option value="">Scegli…</option>
              {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          {pos.piano && (
            <>
              <div className="segmenti" role="group" aria-label="Effetto">
                <button type="button" aria-pressed={riduce === 'rata'} onClick={() => setRiduce('rata')}>Riduce la rata</button>
                <button type="button" aria-pressed={riduce === 'durata'} onClick={() => setRiduce('durata')}>Riduce la durata</button>
              </div>
              {v > 0 && <div className="small muted">{riduce === 'rata' ? <>Rata da <b>{euro(rataPrima)}</b> a <b>{euro(rataDopo)}</b>, durata invariata.</> : <>Rata invariata ({euro(rataPrima)}), fine del mutuo il <b>{dataBreve(fineDopo ?? '')}</b>.</>}</div>}
              {ricorrente && riduce === 'rata' && <button type="button" className="interruttore" aria-pressed={aggiornaRic} onClick={() => setAggiornaRic(!aggiornaRic)}><span className="traccia" />Aggiorna anche la spesa ricorrente «{ricorrente.descrizione}»</button>}
            </>
          )}
          <button type="button" className="btn pieno" onClick={registra}>Registra estinzione</button>
        </>
      )}
      {ops.length > 0 && (
        <div className="small" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[...ops].reverse().slice(0, 8).map((o) => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>{dataBreve(o.data)} · Estinzione parziale{o.contoId ? ` · ${nomeConto(o.contoId)}` : ''}</span>
              <span className="num">{euro(o.importo)}
                {o.id === (pos.operazioni ?? []).slice(-1)[0]?.id && <button type="button" className="link" style={{ marginLeft: 6, minHeight: 32 }} onClick={async () => { if (confirm("Annullare l'ultima estinzione? Il piano torna com'era e il movimento sul conto viene eliminato.")) { await annullaUltima(store, pos); toast('Estinzione annullata'); vai('patrimonio'); } }}>annulla</button>}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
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

