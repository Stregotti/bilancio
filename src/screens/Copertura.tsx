import { useStato } from '../data/store';
import { andamentoCassa, coperturaCarte, dataBreve, euro, oggi, periodoDi, type CoperturaCarte } from '../data/calc';
import { vai } from '../ui/comuni';

export const useCopertura = () => {
  const s = useStato();
  return coperturaCarte(s.conti, s.movimenti, oggi());
};

const inRischio = (c: CoperturaCarte) => c.netto < 0 || !!c.primoScoperto;

// Avviso in Home quando le carte da addebitare superano il saldo del conto di addebito.
// Se quel conto è nel Cash Flow, l'avviso guarda il saldo giorno per giorno con stipendio e previsioni datate:
// rosso se il saldo va davvero sotto zero, ambra se l'addebito è coperto da un accredito previsto prima.
export function AvvisoCopertura() {
  const s = useStato();
  const rischi = useCopertura().filter(inRischio);
  if (rischi.length === 0) return null;
  const g = s.impostazioni.giornoInizioPeriodo;
  return (
    <>
      {rischi.map((c) => {
        const prossimo = c.primoScoperto ?? c.addebiti[0];
        const andamento = c.conto.liquidita && prossimo ? andamentoCassa(periodoDi(prossimo.data, g), s.conti, s.movimenti, s.previsioni, oggi(), s.categorie, g) : null;
        const minimo = andamento?.minimo;
        const coperto = !!andamento && (!minimo || minimo.saldo >= 0);
        const colore = coperto ? 'var(--warn-fill)' : 'var(--bad-fill)';
        return (
          <section key={c.conto.id} className="scheda" style={{ borderColor: colore, background: coperto ? '#FDF6E9' : '#FDF1EF', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }} role="alert">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <b style={{ fontSize: 14, color: coperto ? 'var(--warn-text)' : 'var(--bad-text)' }}>Copertura carte su {c.conto.nome}</b>
              <b className={`num ${coperto ? 'warn-text' : 'bad-text'}`} style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{coperto ? 'coperta' : minimo ? `${euro(minimo.saldo)} il ${dataBreve(minimo.data)}` : `mancano ${euro(-c.netto)}`}</b>
            </div>
            <div className="small" style={{ fontSize: 13 }}>
              Carte da addebitare {euro(c.debitoCarte)} contro un saldo di {euro(c.saldo)}.
              {prossimo && <> Prossimo addebito: <b>{prossimo.carta.nome} il {dataBreve(prossimo.data)}</b>, {euro(prossimo.importo)}{prossimo.stimato ? ' (stima)' : ''}.</>}
              {coperto && ' Gli accrediti previsti prima di allora (stipendio e previsioni con data) bastano a coprirlo.'}
              {!coperto && minimo && ' Anche contando gli accrediti previsti, il saldo scende sotto zero.'}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="small muted">{andamento ? 'Dal saldo giorno per giorno del Cash Flow' : 'Stipendi in arrivo non considerati'}</span>
              <button type="button" className="link" onClick={() => vai(andamento ? 'budget?cf=1' : 'patrimonio?conti=1')}>Dettaglio</button>
            </div>
          </section>
        );
      })}
    </>
  );
}

// Dettaglio nello Stato Patrimoniale, sotto il conto di addebito.
export function DettaglioCopertura({ c }: { c: CoperturaCarte }) {
  const rischio = inRischio(c);
  return (
    <div style={{ padding: '0 14px 12px 58px', display: 'flex', flexDirection: 'column', gap: 6, borderBottom: '1px solid var(--line-soft)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
        <span className="muted">Al netto delle carte da addebitare ({euro(c.debitoCarte)})</span>
        <b className={`num ${rischio ? 'bad-text' : 'ok-text'}`} style={{ whiteSpace: 'nowrap' }}>{euro(c.netto, true)}</b>
      </div>
      {c.addebiti.map((a) => (
        <div key={a.carta.id + a.data} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }} className="muted">
          <span>{dataBreve(a.data)} · {a.carta.nome} {euro(a.importo, true)}{a.stimato ? ' (stima)' : ''}</span>
          <span className={`num ${a.saldoDopo < 0 ? 'bad-text' : ''}`} style={{ fontWeight: a.saldoDopo < 0 ? 700 : 400, whiteSpace: 'nowrap' }}>poi {euro(a.saldoDopo, true)}</span>
        </div>
      ))}
    </div>
  );
}
