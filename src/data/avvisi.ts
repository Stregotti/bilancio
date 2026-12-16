// Notifiche sul telefono generate dall'app stessa, subito dopo un movimento registrato (nessun servizio esterno:
// i testi con saldi e budget non escono dal dispositivo):
// - rischio di saldo sotto la soglia sul conto scelto prima del prossimo stipendio;
// - budget del mese superato (categoria o macro-categoria).
// Nell'app per gli store diventeranno notifiche locali native; qui si usano le notifiche del browser.
import { storePersonale } from './store';
import type { Movimento } from './types';
import { budgetVoce, contoEconomico, coperturaCarte, daIso, euro, giornoInizioPml, isoData, nelPeriodo, oggi, periodoDi, saldoConto, statoBudget } from './calc';
import { scadenze } from './scadenze';

const CHIAVE_INVIATI = 'bilancio-avvisi-inviati';

function inviati(): Record<string, string> { try { return JSON.parse(localStorage.getItem(CHIAVE_INVIATI) || '{}'); } catch { return {}; } }
function segna(chiave: string, valore: string) { try { localStorage.setItem(CHIAVE_INVIATI, JSON.stringify({ ...inviati(), [chiave]: valore })); } catch { /* non indispensabile */ } }

/** Il dispositivo permette le notifiche? */
export function notificheSupportate() { return typeof window !== 'undefined' && 'Notification' in window; }
export function notifichePermesse() { return notificheSupportate() && Notification.permission === 'granted'; }

/** Chiede il permesso al sistema; true se concesso. */
export async function chiediPermessoNotifiche(): Promise<boolean> {
  if (!notificheSupportate()) return false;
  if (Notification.permission === 'granted') return true;
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

/** Mostra una notifica sul dispositivo (tramite il service worker se attivo, così il tocco riapre l'app). */
export async function notifica(titolo: string, testo: string, percorso = '') {
  if (!notifichePermesse()) return false;
  const opzioni: NotificationOptions = { body: testo, tag: titolo, icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url: './#/' + percorso } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) { await reg.showNotification(titolo, opzioni); return true; }
  } catch { /* si prova senza service worker */ }
  try { new Notification(titolo, opzioni); return true; } catch { return false; }
}

export interface PrevisioneSaldo { saldo: number; minimo: number; data: string; stipendio: string; uscite: { data: string; testo: string; importo: number }[] }

/** Saldo del conto fino al prossimo stipendio: addebiti delle carte e ricorrenti previsti, e il punto più basso. */
export function previsioneSaldo(contoId: string, oggiIso = oggi()): PrevisioneSaldo | null {
  const s = storePersonale.get();
  const conto = s.conti.find((c) => c.id === contoId);
  if (!conto) return null;
  const stipendio = periodoDi(oggiIso, s.impostazioni.giornoInizioPeriodo).fine;
  const saldo = Math.round(saldoConto(conto, s.movimenti) * 100) / 100;
  const voci: { data: string; testo: string; importo: number }[] = [];
  for (const a of coperturaCarte(s.conti, s.movimenti, oggiIso).find((x) => x.conto.id === contoId)?.addebiti ?? []) {
    if (a.data < stipendio) voci.push({ data: a.data, testo: `Addebito ${a.carta.nome}`, importo: -a.importo });
  }
  const ids = new Set(s.movimenti.map((m) => m.id));
  const ieri = (() => { const d = daIso(stipendio); d.setDate(d.getDate() - 1); return isoData(d); })();
  for (const r of s.ricorrenti.filter((x) => x.attiva)) {
    const saltate = new Set((r.saltate ?? '').split(',').filter(Boolean));
    for (const d of scadenze(r, ieri)) {
      if (d < oggiIso || saltate.has(d) || ids.has(`ric-${r.id}-${d}`)) continue;
      const esce = r.contoId === contoId && r.tipo !== 'entrata';
      const entra = (r.tipo === 'entrata' && r.contoId === contoId) || (r.tipo === 'giroconto' && r.contoDestId === contoId);
      if (esce) voci.push({ data: d, testo: r.descrizione, importo: -r.importo });
      else if (entra) voci.push({ data: d, testo: r.descrizione, importo: r.importo });
    }
  }
  voci.sort((a, b) => a.data.localeCompare(b.data));
  let corrente = saldo, minimo = saldo, data = oggiIso;
  for (const v of voci) { corrente += v.importo; if (corrente < minimo) { minimo = corrente; data = v.data; } }
  return { saldo, minimo: Math.round(minimo * 100) / 100, data, stipendio, uscite: voci.filter((v) => v.importo < 0) };
}

/** Dopo un movimento registrato da me nella contabilità personale. */
export async function controllaDopoSalvataggio(movimenti: Movimento[]) {
  const s = storePersonale.get();
  const imp = s.impostazioni;
  if (!imp.notifiche || !notifichePermesse() || !movimenti.some((m) => !m.eliminato)) return;
  // Saldo sotto la soglia prima dello stipendio: avvisa quando il rischio compare (una volta per periodo) e se peggiora.
  if (imp.avvisoSaldo?.contoId) {
    const p = previsioneSaldo(imp.avvisoSaldo.contoId);
    const nome = s.conti.find((c) => c.id === imp.avvisoSaldo!.contoId)?.nome ?? 'conto';
    if (p) {
      const chiave = `saldo-${imp.avvisoSaldo.contoId}-${p.stipendio}`;
      const prima = Number(inviati()[chiave] ?? NaN);
      if (p.minimo < imp.avvisoSaldo.soglia && (Number.isNaN(prima) || p.minimo < prima - 50)) {
        const quando = p.data === oggi() ? 'già oggi' : `il ${p.data.split('-').reverse().slice(0, 2).join('/')}`;
        await notifica(`Bilancio: ${nome} sotto ${euro(imp.avvisoSaldo.soglia, true)}`,
          `Prima dello stipendio il saldo può scendere a ${euro(p.minimo, true)} (${quando}). Oggi: ${euro(p.saldo, true)}.`, 'patrimonio?conti=1');
        segna(chiave, String(p.minimo));
      } else if (p.minimo >= imp.avvisoSaldo.soglia && !Number.isNaN(prima)) segna(chiave, '');
    }
  }
  // Budget superato nel mese (o periodo) in corso, per le categorie toccate da queste spese.
  if (imp.avvisoBudget !== false) {
    const per = periodoDi(oggi(), giornoInizioPml(imp));
    const spese = movimenti.filter((m) => !m.eliminato && m.tipo === 'spesa' && m.categoriaId && m.data >= per.inizio && m.data < per.fine);
    if (!spese.length) return;
    const ce = contoEconomico(nelPeriodo(s.movimenti, per), s.categorie);
    const avvisi: string[] = [];
    for (const m of spese) {
      const cat = s.categorie.find((c) => c.id === m.categoriaId);
      if (!cat) continue;
      for (const [livello, chiaveB, nome, speso] of [['sotto', cat.id, cat.nome, ce.perCategoria.get(cat.id) ?? 0], ['macro', cat.macro, cat.macro, ce.perMacro.get(cat.macro) ?? 0]] as const) {
        const b = budgetVoce(s.budget, s.categorie, per.anno, livello, chiaveB, [per.mese]);
        if (!b || statoBudget(speso, b) !== 'oltre') continue;
        const chiave = `budget-${livello}-${chiaveB}-${per.inizio}`;
        if (inviati()[chiave]) continue;
        segna(chiave, '1');
        avvisi.push(`${nome}: ${euro(speso, true)} su ${euro(b, true)}`);
      }
    }
    if (avvisi.length) await notifica(`Bilancio: budget superato (${per.etichetta})`, avvisi.join('\n'), 'report');
  }
}
