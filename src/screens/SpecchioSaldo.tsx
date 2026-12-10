// Specchio del saldo tra i componenti della Famiglia: in Home (Personale e Famiglia) e in Patrimonio → Conti.
// Tocca per aprire Regola i conti.
import { useStatoDi } from '../data/store';
import { euro } from '../data/calc';
import { conguagliDaRegistrare, saldoTraVoi } from '../data/famiglia';
import { famigliaImpostata } from '../data/sync';
import { Icona, vai } from '../ui/comuni';

export function SpecchioSaldo() {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  if (!famigliaImpostata() || !fam.pronto || (fam.impostazioni.membri?.length ?? 0) < 2) return null;
  const sv = saldoTraVoi();
  const io = pers.impostazioni.membroId;
  const mia = sv.righe.find((r) => r.membroId === io);
  const altra = sv.righe.find((r) => r.membroId !== io);
  const daRegistrare = conguagliDaRegistrare().length;
  let titolo = 'Tra voi siete in pari';
  let colore = 'var(--ok)';
  if (sv.importo > 0 && sv.da && sv.a) {
    titolo = io === sv.a.membroId ? `${sv.da.nome} ti deve ${euro(sv.importo)}`
      : io === sv.da.membroId ? `Devi ${euro(sv.importo)} a ${sv.a.nome}`
      : `${sv.da.nome} deve ${euro(sv.importo)} a ${sv.a.nome}`;
    colore = sv.importo >= sv.soglia ? 'var(--bad-fill)' : 'var(--ink)';
  }
  return (
    <button type="button" className="scheda" onClick={() => vai('altro/regola')} aria-label={`Saldo tra voi: ${titolo}. Apri Regola i conti`}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 0, borderLeft: '4px solid var(--famiglia)', textAlign: 'left', font: 'inherit', color: 'inherit', minHeight: 56 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="small muted">Saldo tra voi · spese di Famiglia anticipate</div>
        <div style={{ fontWeight: 700, fontSize: 15, color: colore }}>{titolo}</div>
        {mia && altra && (
          <div className="small muted num">{mia.membroId === io ? 'Tu' : mia.nome} {euro(mia.anticipato)} · {altra.nome} {euro(altra.anticipato)}{daRegistrare ? ` · ${daRegistrare === 1 ? 'un bonifico' : `${daRegistrare} bonifici`} da registrare` : ''}</div>
        )}
      </div>
      <Icona nome="dx" size={18} />
    </button>
  );
}
