import { useStato } from '../data/store';
import { coperturaCarte, dataBreve, euro, oggi, type CoperturaCarte } from '../data/calc';
import { vai } from '../ui/comuni';

export const useCopertura = () => {
  const s = useStato();
  return coperturaCarte(s.conti, s.movimenti, oggi());
};

const inRischio = (c: CoperturaCarte) => c.netto < 0 || !!c.primoScoperto;

// Avviso in Home: compare solo quando le carte da addebitare superano il saldo del conto di addebito.
export function AvvisoCopertura() {
  const rischi = useCopertura().filter(inRischio);
  if (rischi.length === 0) return null;
  return (
    <>
      {rischi.map((c) => {
        const prossimo = c.primoScoperto ?? c.addebiti[0];
        return (
          <section key={c.conto.id} className="scheda" style={{ borderColor: 'var(--bad-fill)', background: '#FDF1EF', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }} role="alert">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <b style={{ fontSize: 14, color: 'var(--bad-text)' }}>Copertura carte su {c.conto.nome}</b>
              <b className="num bad-text" style={{ fontSize: 14, whiteSpace: 'nowrap' }}>mancano {euro(-c.netto)}</b>
            </div>
            <div className="small" style={{ fontSize: 13 }}>
              Carte da addebitare {euro(c.debitoCarte)} contro un saldo di {euro(c.saldo)}.
              {prossimo && <> Prossimo addebito: <b>{prossimo.carta.nome} il {dataBreve(prossimo.data)}</b>, {euro(prossimo.importo)}{prossimo.stimato ? ' (stima, estratto ancora aperto)' : ''}.</>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="small muted">Stipendi in arrivo non considerati</span>
              <button type="button" className="link" onClick={() => vai('altro')}>Dettaglio</button>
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
