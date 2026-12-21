import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { storeFamiglia, storePersonale, useContabilita, useStato } from './data/store';
import { registraDebiti } from './data/patrimonio';
import { allineaFamiglia, normalizzaFamiglia, normalizzaPersonale } from './data/famiglia';
import { controllaDopoSalvataggio } from './data/avvisi';
import { Nav, Toast, useRotta } from './ui/comuni';
import { Home } from './screens/Home';
import { Inserimento } from './screens/Inserimento';
import { Movimenti, type FiltroMovimenti } from './screens/Movimenti';
import { Bilancio, BudgetCashFlow, Report } from './screens/Report';
import { Patrimonio } from './screens/Patrimonio';
import { Proposte } from './screens/Proposte';
import { Doppioni } from './screens/Doppioni';
import { Altro } from './screens/Altro';
import { avviaSincronizzazioneAutomatica } from './data/sync';
import { generaAutomatiche } from './data/scadenze';
import { useBloccato } from './sicurezza/blocco';
import { SchermataBlocco } from './screens/Blocco';
import { useCifreNascoste } from './data/privacy';

function App() {
  const { percorso, parametri } = useRotta();
  const s = useStato();
  const aggiornamento = useAggiornamento();
  const bloccato = useBloccato();
  useCifreNascoste(); // ridisegna tutto quando si nascondono o mostrano le cifre
  // Ricorrenti automatiche arrivate a scadenza: all'apertura, quando cambiano e al ritorno in primo piano.
  useEffect(() => { if (s.pronto) generaAutomatiche().catch(() => {}); }, [s.pronto, s.ricorrenti]);
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') generaAutomatiche().catch(() => {}); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  if (bloccato) return <SchermataBlocco />;
  if (!s.pronto) return <div className="vuoto" style={{ paddingTop: 80 }}>Caricamento…</div>;

  const [sezione, sotto] = percorso.split('/');
  if (sezione === 'nuovo') return <><Inserimento key={parametri.get('id') ?? 'nuovo'} id={parametri.get('id')} /><Toast /></>;

  return (
    <div className="app">
      {aggiornamento && (
        <div className="banner-aggiorna">È disponibile una nuova versione
          <button type="button" className="btn pieno" onClick={aggiornamento}>Aggiorna</button>
        </div>
      )}
      {sezione === 'movimenti' ? <Movimenti key={`${parametri.get('conto') ?? ''}|${parametri.get('filtro') ?? ''}|${parametri.get('d') ?? ''}`} soloComuni={parametri.get('comuni') === '1'} contoId={parametri.get('conto') || undefined}
        filtro={(parametri.get('filtro') as FiltroMovimenti) || undefined} giorno={parametri.get('g') ? Number(parametri.get('g')) : undefined} delta={parametri.get('d') ? Number(parametri.get('d')) : undefined} />
        : sezione === 'bilancio' ? <Bilancio />
        : sezione === 'budget' ? <BudgetCashFlow key={parametri.get('cf') ?? ''} cashFlow={parametri.get('cf') === '1'} />
        : sezione === 'patrimonio' ? <Patrimonio key={parametri.get('conti') ?? ''} conti={parametri.get('conti') === '1'} />
        : sezione === 'proposte' ? <Proposte />
        : sezione === 'doppioni' ? <Doppioni />
        : sezione === 'report' ? <Report />
        : sezione === 'altro' ? <Altro sezione={sotto} />
        : <Home />}
      <Nav attiva={sezione || 'home'} senzaPiu={sezione === 'altro' && sotto === 'importa'} />
      <Toast />
    </div>
  );
}

// Service worker: offline + avviso quando è pubblicata una nuova versione.
function useAggiornamento() {
  const [azione, setAzione] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return;
    let ricarica = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!ricarica) { ricarica = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const offri = (w: ServiceWorker) => setAzione(() => () => w.postMessage('skipWaiting'));
      if (reg.waiting && navigator.serviceWorker.controller) offri(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offri(w); });
      });
      // Controlla gli aggiornamenti quando l'app torna in primo piano.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch((e) => console.warn('Service worker non registrato', e));
  }, []);
  return azione;
}

const aggiornaDebiti = () => registraDebiti([...storePersonale.get().patrimonio, ...storeFamiglia.get().patrimonio]);
storePersonale.subscribe(aggiornaDebiti);
storeFamiglia.subscribe(aggiornaDebiti);
storeFamiglia.autore = () => storePersonale.get().impostazioni.membroId;
storePersonale.normalizza = normalizzaPersonale;
storeFamiglia.normalizza = normalizzaFamiglia;
storePersonale.onSalvati = (ms) => { controllaDopoSalvataggio(ms).catch(() => {}); allineaFamiglia(ms).catch((e) => console.warn('Allineamento Famiglia non riuscito', e)); };
avviaSincronizzazioneAutomatica();
createRoot(document.getElementById('root')!).render(<App />);
