import { useState } from 'react';
import { nuovoId, store, useStato } from '../data/store';
import type { Categoria } from '../data/types';
import { Selettore, toast } from '../ui/comuni';

// Modifica dell'albero delle categorie: rinominare, spostare, aggiungere, disattivare.
// Le categorie non si cancellano: disattivate spariscono dall'inserimento ma restano nello storico.
export function EditorCategorie() {
  const s = useStato();
  const [tipo, setTipo] = useState<'spesa' | 'entrata'>('spesa');
  const [aperta, setAperta] = useState<Categoria | null>(null);
  const cat = s.categorie.filter((c) => c.tipo === tipo).sort((a, b) => a.ordine - b.ordine);
  const macro = [...new Set(cat.map((c) => c.macro))];
  const predefinita = tipo === 'entrata' ? 'Altre entrate' : 'Altre spese';
  const voci = [...new Set(cat.map((c) => c.voceCashFlow).filter((v): v is string => !!v && v !== predefinita))].sort((a, b) => a.localeCompare(b, 'it'));

  async function salva(c: Categoria) {
    const nome = c.nome.trim(), m = c.macro.trim();
    if (!nome || !m) return toast('Nome e macro-categoria sono obbligatori');
    if (s.categorie.some((x) => x.id !== c.id && x.tipo === c.tipo && x.nome.toLowerCase() === nome.toLowerCase() && x.attiva)) return toast('Esiste già una voce con questo nome');
    const altre = s.categorie.filter((x) => x.id !== c.id);
    await store.salvaCategorie([...altre, { ...c, nome, macro: m, voceCashFlow: c.voceCashFlow?.trim() || undefined }]);
    toast('Categoria salvata');
    setAperta(null);
  }

  const nuova = (m: string) => setAperta({ id: nuovoId(), tipo, macro: m, nome: '', attiva: true, ordine: Math.max(0, ...s.categorie.map((x) => x.ordine)) + 1 });

  if (aperta) {
    const esiste = s.categorie.some((c) => c.id === aperta.id);
    const usi = s.movimenti.filter((m) => m.categoriaId === aperta.id && !m.eliminato).length;
    return (
      <>
        <label className="campo">Nome<input value={aperta.nome} onChange={(e) => setAperta({ ...aperta, nome: e.target.value })} autoFocus /></label>
        <SceltaONuova etichetta="Macro-categoria" valore={aperta.macro} opzioni={macro} nuova="Nuova macro-categoria…" onCambia={(v) => setAperta({ ...aperta, macro: v })} />
        <SceltaONuova etichetta="Voce di Cash Flow" valore={aperta.voceCashFlow ?? ''} opzioni={voci} vuota={predefinita} nuova="Nuova voce…" onCambia={(v) => setAperta({ ...aperta, voceCashFlow: v || undefined })} />
        <p className="small muted" style={{ margin: 0 }}>La riga del Cash Flow in cui finisce questa categoria. «Nuova voce…» crea una riga nuova.</p>
        {esiste && <p className="small muted" style={{ margin: 0 }}>Usata in {usi} movimenti: rinominarla aggiorna anche quelli.</p>}
        <button type="button" className="btn pieno largo" onClick={() => salva(aperta)}>Salva</button>
        {esiste && (
          <button type="button" className="btn pericolo largo" onClick={() => salva({ ...aperta, attiva: !aperta.attiva })}>
            {aperta.attiva ? 'Disattiva (resta nello storico)' : 'Riattiva'}
          </button>
        )}
        <button type="button" className="btn bordo largo" onClick={() => setAperta(null)}>Annulla</button>
      </>
    );
  }

  return (
    <>
      <Selettore etichetta="Tipo" valore={tipo} onCambia={setTipo} valori={[{ v: 'spesa', t: 'Spese' }, { v: 'entrata', t: 'Entrate' }]} />
      {macro.map((m) => (
        <section className="sezione" key={m} style={{ gap: 6 }}>
          <div className="sezione-titolo"><h2>{m}</h2><button type="button" className="link" onClick={() => nuova(m)}>+ Voce</button></div>
          <div className="scheda">
            {cat.filter((c) => c.macro === m).map((c) => (
              <button type="button" key={c.id} className="riga" onClick={() => setAperta(c)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left', opacity: c.attiva ? 1 : 0.5 }}>
                <div className="corpo"><div className="titolo">{c.nome}{c.attiva ? '' : ' (disattivata)'}</div>{c.voceCashFlow && <div className="sotto">Cash Flow: {c.voceCashFlow}</div>}</div>
              </button>
            ))}
          </div>
        </section>
      ))}
      <button type="button" className="btn bordo largo" onClick={() => nuova('')}>Nuova macro-categoria</button>
    </>
  );
}

/** Menu a tendina con le scelte esistenti e «Nuova…», che apre un campo di testo (le liste suggerite non funzionano su iPhone). */
function SceltaONuova({ etichetta, valore, opzioni, vuota, nuova, onCambia }: { etichetta: string; valore: string; opzioni: string[]; vuota?: string; nuova: string; onCambia: (v: string) => void }) {
  const [scrivi, setScrivi] = useState(!!valore && !opzioni.includes(valore) && valore !== vuota);
  const NUOVA = '__nuova__';
  return (
    <>
      <label className="campo">{etichetta}
        <select value={scrivi ? NUOVA : valore === vuota ? '' : valore} onChange={(e) => { if (e.target.value === NUOVA) { setScrivi(true); onCambia(''); } else { setScrivi(false); onCambia(e.target.value); } }}>
          {vuota !== undefined ? <option value="">{vuota}</option> : !valore && !scrivi && <option value="">Scegli…</option>}
          {opzioni.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value={NUOVA}>{nuova}</option>
        </select>
      </label>
      {scrivi && <label className="campo">Nome della {etichetta.toLowerCase()}<input value={valore} onChange={(e) => onCambia(e.target.value)} autoFocus /></label>}
    </>
  );
}
