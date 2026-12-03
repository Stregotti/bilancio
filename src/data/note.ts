// Nota integrativa: funzioni comuni a schermate ed export.
import type { Stato } from './store';
import type { CollegamentoNota, Nota } from './types';
import { euro, MESI, MESI_BREVI } from './calc';

const meseEsteso = (chiave: string) => { const [a, m] = chiave.split('-').map(Number); return `${MESI[m - 1][0].toUpperCase()}${MESI[m - 1].slice(1)} ${a}`; };

export const noteAttive = (s: Stato) => s.note.filter((n) => !n.eliminato);
export const noteDi = (s: Stato, c: CollegamentoNota, a: string) => noteAttive(s).filter((n) => n.collegamento === c && n.collegatoA === a);

/** Descrizione breve dell'oggetto a cui è collegata la nota. */
export function etichettaCollegamento(n: Nota, s: Stato, importo: (v: number) => string = euro): string | null {
  if (n.collegamento === 'nessuno' || !n.collegatoA) return null;
  if (n.collegamento === 'periodo') return meseEsteso(n.collegatoA);
  if (n.collegamento === 'conto') return `Conto · ${s.conti.find((c) => c.id === n.collegatoA)?.nome ?? 'eliminato'}`;
  if (n.collegamento === 'categoria') { const c = s.categorie.find((x) => x.id === n.collegatoA); return `Categoria · ${c ? c.nome : 'eliminata'}`; }
  const m = s.movimenti.find((x) => x.id === n.collegatoA);
  if (!m) return 'Movimento eliminato';
  const [, mm, gg] = m.data.split('-');
  const nome = m.descrizione || s.categorie.find((c) => c.id === m.categoriaId)?.nome || 'Giroconto';
  return `${Number(gg)} ${MESI_BREVI[Number(mm) - 1]} ${m.data.slice(0, 4)} · ${nome} · ${importo(m.importo)}`;
}

