// Etichetta dei giroconti che hanno dall'altra parte una posizione del Patrimonio (fondo, debito) invece di un conto.
import type { Movimento, Posizione } from '../data/types';

export function descriviGiroconto(m: Movimento, nomeConto: (id: string) => string | undefined, patrimonio: Posizione[]): string | undefined {
  if (m.tipo !== 'giroconto') return undefined;
  const pos = m.posizioneId ? patrimonio.find((p) => p.id === m.posizioneId)?.nome ?? 'posizione' : undefined;
  if (m.causale === 'investimento') return `${nomeConto(m.contoId) ?? ''} → ${pos ?? 'investimento'}`;
  if (m.causale === 'disinvestimento') return `${pos ?? 'investimento'} → ${nomeConto(m.contoDestId ?? '') ?? ''}`;
  if (m.causale === 'estinzione') return `${nomeConto(m.contoId) ?? ''} → estinzione ${pos ?? 'debito'}`;
  return undefined;
}
