// Schermata di blocco e tastierino per il PIN.
import { useEffect, useRef, useState } from 'react';
import {
  cancellaDatiDispositivo, secondiDiAttesa, sbloccaConBiometria, useConfigBlocco, verificaPin,
} from '../sicurezza/blocco';
import { useStato } from '../data/store';
import { Icona } from '../ui/comuni';
import { alternaCifre, useCifreNascoste } from '../data/privacy';

export function Tastierino({ lunghezza, onCompleto, errore }: {
  lunghezza: number; onCompleto: (pin: string) => void; errore?: number;
}) {
  const [pin, setPin] = useState('');
  const [scuoti, setScuoti] = useState(false);
  useEffect(() => {
    if (!errore) return;
    setPin(''); setScuoti(true);
    const t = setTimeout(() => setScuoti(false), 400);
    return () => clearTimeout(t);
  }, [errore]);
  const premi = (c: string) => {
    if (pin.length >= lunghezza) return;
    const n = pin + c;
    setPin(n);
    if (n.length === lunghezza) setTimeout(() => { onCompleto(n); setPin(''); }, 120);
  };
  return (
    <div className="pin-tastierino">
      <div className={`pallini${scuoti ? ' scuoti' : ''}`} aria-label={`${pin.length} cifre su ${lunghezza}`}>
        {Array.from({ length: lunghezza }, (_, i) => <span key={i} className={i < pin.length ? 'pieno' : ''} />)}
      </div>
      <div className="tasti">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => <button type="button" key={c} onClick={() => premi(c)}>{c}</button>)}
        <span />
        <button type="button" onClick={() => premi('0')}>0</button>
        <button type="button" aria-label="Cancella" onClick={() => setPin(pin.slice(0, -1))}><Icona nome="sx" /></button>
      </div>
    </div>
  );
}

export function SchermataBlocco() {
  const config = useConfigBlocco();
  const s = useStato();
  const [errore, setErrore] = useState(0);
  const [attesa, setAttesa] = useState(secondiDiAttesa());
  const [dimenticato, setDimenticato] = useState(false);
  const provato = useRef(false);

  useEffect(() => {
    if (attesa <= 0) return;
    const t = setInterval(() => setAttesa(secondiDiAttesa()), 1000);
    return () => clearInterval(t);
  }, [attesa > 0]);

  // Propone subito impronta / Face ID (se il telefono non lo consente senza un tocco, resta il pulsante).
  useEffect(() => {
    if (config?.credenziale && !provato.current) { provato.current = true; sbloccaConBiometria(); }
  }, []);

  const nascoste = useCifreNascoste();
  if (!config) return null;
  const daInviare = s.daInviare?.length ?? 0;

  if (dimenticato) {
    return (
      <div className="blocco">
        <h1>PIN dimenticato</h1>
        <p className="small" style={{ textAlign: 'center', maxWidth: 320 }}>
          Per sicurezza il PIN non si può recuperare. Puoi cancellare i dati da questo telefono e ricollegare Google Drive: i movimenti sincronizzati tornano tutti.
          {daInviare > 0 && <><br /><b>Attenzione: {daInviare} modifiche non sono ancora su Drive e andrebbero perse.</b></>}
        </p>
        <button type="button" className="btn pericolo largo" onClick={() => cancellaDatiDispositivo()}>Cancella i dati da questo telefono</button>
        <button type="button" className="btn largo" onClick={() => setDimenticato(false)}>Annulla</button>
      </div>
    );
  }

  return (
    <div className="blocco">
      <button type="button" className="icona-btn" onClick={alternaCifre} aria-pressed={nascoste}
        aria-label={nascoste ? 'Entra con le cifre visibili' : 'Entra con le cifre nascoste'}
        style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 12px)', right: 12, display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 10px', color: 'inherit' }}>
        <Icona nome={nascoste ? 'occhioChiuso' : 'occhio'} size={20} /><span className="small">{nascoste ? 'Cifre nascoste' : 'Cifre visibili'}</span>
      </button>
      <div className="lucchetto"><Icona nome="lucchetto" size={28} /></div>
      <h1>Bilancio</h1>
      <p className="small" style={{ margin: 0, minHeight: 20 }}>
        {attesa > 0 ? `Troppi tentativi: riprova tra ${attesa} s` : errore ? 'PIN errato' : 'Inserisci il PIN'}
      </p>
      {attesa > 0 ? <div style={{ height: 330 }} /> : (
        <Tastierino lunghezza={config.lunghezza} errore={errore}
          onCompleto={async (pin) => { if (!(await verificaPin(pin))) { setErrore((e) => e + 1); setAttesa(secondiDiAttesa()); } }} />
      )}
      {config.credenziale && (
        <button type="button" className="btn largo" onClick={() => sbloccaConBiometria()}>
          <Icona nome="impronta" size={20} /> Usa impronta o Face ID
        </button>
      )}
      <button type="button" className="link-btn" onClick={() => setDimenticato(true)}>PIN dimenticato?</button>
    </div>
  );
}
