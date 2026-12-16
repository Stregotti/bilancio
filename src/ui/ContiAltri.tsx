// Nei moduli dei giroconti: i conti dell'altra contabilità (conti della Famiglia nel Personale, componenti nella Famiglia).
import { useStatoDi } from '../data/store';
import { contiFamiglia, PREFISSO_FAMIGLIA, PREFISSO_MEMBRO, type VersoComponente } from '../data/famiglia';
import { famigliaImpostata } from '../data/sync';

export function OpzioniContiAltri({ contabilita, escludi }: { contabilita: 'personale' | 'famiglia'; escludi?: string }) {
  const fam = useStatoDi('famiglia');
  const pers = useStatoDi('personale');
  if (contabilita === 'personale') {
    if (!famigliaImpostata()) return null;
    const conti = contiFamiglia(fam.conti).filter((c) => c.tipo !== 'temporaneo' && PREFISSO_FAMIGLIA + c.id !== escludi);
    return conti.length ? <optgroup label="Conti della Famiglia">{conti.map((c) => <option key={c.id} value={PREFISSO_FAMIGLIA + c.id}>{c.nome} (Famiglia)</option>)}</optgroup> : null;
  }
  const io = pers.impostazioni.membroId;
  return <optgroup label="Conto personale di…">{(fam.impostazioni.membri ?? []).map((m) => <option key={m.id} value={PREFISSO_MEMBRO + m.id}>{m.nome}{m.id === io ? ' (tu)' : ''}</option>)}</optgroup>;
}

/** Motivo di un bonifico dalla Famiglia a un componente. */
export function MotivoBonifico({ valore, onCambia }: { valore: VersoComponente; onCambia: (v: VersoComponente) => void }) {
  return (
    <>
      <div className="chips" role="group" aria-label="Motivo">
        <button type="button" className="chip" aria-pressed={valore === 'restituzione'} onClick={() => onCambia('restituzione')}>Restituzione contributo</button>
        <button type="button" className="chip" aria-pressed={valore === 'rimborso'} onClick={() => onCambia('rimborso')}>Rimborso spese anticipate</button>
      </div>
      <div className="small muted">{valore === 'rimborso' ? 'Cala il credito di chi riceve nel Saldo tra voi.' : 'Riduce i contributi di chi riceve alla Famiglia.'}</div>
    </>
  );
}
