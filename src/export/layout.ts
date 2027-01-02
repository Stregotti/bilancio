// Export Excel nel layout del "Bilancio personale": un foglio per mese (giorni × voci, con TOT, totali per
// macro-categoria e avanzo a budget), più SPESE, ENTRATE, CashFlow e Movimenti. Formule vere, con il valore
// già calcolato, così il file si legge anche dove le formule non vengono ricalcolate.
import type { Stato } from '../data/store';
import type { Categoria, Movimento, Nota } from '../data/types';
import { etichettaCollegamento } from '../data/note';
import { residuo, valore } from '../data/patrimonio';
import { budgetVoce, cashFlow, contoEconomico, euroVisibile, MESI, periodo, quotaPersonale, ultimoGiorno } from '../data/calc';
import { colonna, creaXlsx, nuovoFoglio, rif, scrivi, serieData, type Foglio } from './xlsx';

const Mese = (i: number) => MESI[i].charAt(0).toUpperCase() + MESI[i].slice(1);
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtNum = (n: number) => String(r2(Math.abs(n)));

interface PosMese { tot: number; macroTot: number; avanzo: number; avanzoMacro: number; totale: number; col: Map<string, number>; colMacro: Map<string, number> }

export function layoutAnno(s: Stato, anno: number): Promise<Uint8Array> {
  const delAnno = s.movimenti.filter((m) => !m.eliminato && m.data.startsWith(`${anno}-`));
  const spese = delAnno.filter((m) => m.tipo === 'spesa');
  const usate = new Set(spese.map((m) => m.categoriaId));
  const ordinate = [...s.categorie].sort((a, b) => a.ordine - b.ordine);
  const voci = ordinate.filter((c) => c.tipo === 'spesa' && (c.attiva || usate.has(c.id)));
  const macro = [...new Set(voci.map((c) => c.macro))];
  const perMacro = macro.map((m) => ({ m, voci: voci.filter((c) => c.macro === m) }));
  const colonne: { c: Categoria; col: number; primaMacro: boolean }[] = [];
  let col = 2;
  for (const g of perMacro) g.voci.forEach((c, i) => colonne.push({ c, col: col++, primaMacro: i === 0 }));
  const ultimaCol = col - 1;
  const fogli: Foglio[] = [];
  const pos: PosMese[] = [];

  // ---------- Fogli mensili ----------
  for (let mi = 0; mi < 12; mi++) {
    const f = nuovoFoglio(Mese(mi));
    const giorni = ultimoGiorno(anno, mi);
    const delMese = spese.filter((m) => Number(m.data.slice(5, 7)) === mi + 1);
    for (const g of perMacro) scrivi(f, colonne.find((x) => x.c.id === g.voci[0].id)!.col, 1, { v: g.m, s: 'intestazione' });
    scrivi(f, 1, 2, { v: 'DATA', s: 'grassetto' });
    colonne.forEach((x) => scrivi(f, x.col, 2, { v: x.c.nome, s: 'grassetto' }));
    const totCol = new Map<string, number>();
    for (let g = 1; g <= giorni; g++) {
      const riga = 2 + g;
      const data = `${anno}-${String(mi + 1).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
      scrivi(f, 1, riga, { v: serieData(data), s: 'data' });
      for (const x of colonne) {
        const importi = delMese.filter((m) => m.data === data && m.categoriaId === x.c.id).map((m) => r2(m.importo * quotaPersonale(m))).filter((v) => v !== 0);
        if (importi.length === 0) continue;
        const somma = r2(importi.reduce((t, v) => t + v, 0));
        totCol.set(x.c.id, r2((totCol.get(x.c.id) ?? 0) + somma));
        if (importi.length === 1) scrivi(f, x.col, riga, { v: importi[0], s: 'euro' });
        else scrivi(f, x.col, riga, { f: importi.map((v, i) => `${v < 0 ? '-' : i ? '+' : ''}${fmtNum(v)}`).join(''), v: somma, s: 'euro' });
      }
    }
    const tot = 3 + giorni, macroTot = tot + 1, avanzo = tot + 3, avanzoMacro = tot + 4, totale = tot + 6;
    const p: PosMese = { tot, macroTot, avanzo, avanzoMacro, totale, col: new Map(), colMacro: new Map() };
    scrivi(f, 1, tot, { v: 'TOT', s: 'grassetto' });
    for (const x of colonne) {
      p.col.set(x.c.id, x.col);
      scrivi(f, x.col, tot, { f: `SUM(${rif(x.col, 3)}:${rif(x.col, tot - 1)})`, v: totCol.get(x.c.id) ?? 0, s: 'euroGrassetto' });
    }
    for (const g of perMacro) {
      const c0 = p.col.get(g.voci[0].id)!, c1 = p.col.get(g.voci[g.voci.length - 1].id)!;
      p.colMacro.set(g.m, c0);
      scrivi(f, c0, macroTot, { f: `SUM(${rif(c0, tot)}:${rif(c1, tot)})`, v: r2(g.voci.reduce((t, c) => t + (totCol.get(c.id) ?? 0), 0)), s: 'euroGrassetto' });
    }
    // Avanzo a budget, cumulato da gennaio (riparte ogni anno).
    scrivi(f, 1, avanzo, { v: 'Avanzo a budget', s: 'grassetto' });
    scrivi(f, 1, avanzoMacro, { v: 'Avanzo a budget', s: 'grassetto' });
    const prev = mi > 0 ? { f: fogli[mi - 1], p: pos[mi - 1] } : null;
    const valPrec = (cella: string) => { const c = prev?.f.celle.get(cella); return typeof c?.v === 'number' ? c.v : 0; };
    for (const x of colonne) {
      const b = budgetVoce(s.budget, s.categorie, anno, 'sotto', x.c.id, [mi]);
      if (b === null) continue;
      const cellaPrec = prev ? rif(x.col, prev.p.avanzo) : '';
      const v = r2((prev ? valPrec(cellaPrec) : 0) + b - (totCol.get(x.c.id) ?? 0));
      scrivi(f, x.col, avanzo, { f: `${prev ? `'${prev.f.nome}'!${cellaPrec}+` : ''}${fmtNum(b)}-${rif(x.col, tot)}`, v, s: 'euro' });
    }
    for (const g of perMacro) {
      const b = budgetVoce(s.budget, s.categorie, anno, 'macro', g.m, [mi]);
      if (b === null) continue;
      const c0 = p.colMacro.get(g.m)!;
      const cellaPrec = prev ? rif(c0, prev.p.avanzoMacro) : '';
      const speso = g.voci.reduce((t, c) => t + (totCol.get(c.id) ?? 0), 0);
      scrivi(f, c0, avanzoMacro, { f: `${prev ? `'${prev.f.nome}'!${cellaPrec}+` : ''}${fmtNum(b)}-${rif(c0, macroTot)}`, v: r2((prev ? valPrec(cellaPrec) : 0) + b - speso), s: 'euroGrassetto' });
    }
    const totMese = r2([...totCol.values()].reduce((t, v) => t + v, 0));
    scrivi(f, 1, totale, { v: `TOTALE SPESE ${Mese(mi).toUpperCase()}`, s: 'grassetto' });
    scrivi(f, 3, totale, { f: `SUM(${rif(2, tot)}:${rif(ultimaCol, tot)})`, v: totMese, s: 'euroGrassetto' });
    const precAnno = s.movimenti.filter((m) => !m.eliminato && m.tipo === 'spesa' && m.data.startsWith(`${anno - 1}-${String(mi + 1).padStart(2, '0')}`)).reduce((t, m) => t + m.importo * quotaPersonale(m), 0);
    if (precAnno > 0) {
      scrivi(f, 6, totale, { v: `Variazione su ${MESI[mi]} ${anno - 1}`, s: 'grassetto' });
      scrivi(f, 9, totale, { v: r2(totMese / precAnno - 1), s: 'percentuale' });
    }
    f.larghezze = { 1: 12, ...Object.fromEntries(colonne.map((x) => [x.col, 11])) };
    f.blocca = { righe: 2, colonne: 1 };
    fogli.push(f);
    pos.push(p);
  }

  // ---------- SPESE: riepilogo per voce ----------
  const sp = nuovoFoglio('SPESE');
  ['Macro-categoria', 'Voce', ...MESI.map((m) => m.slice(0, 3)), 'Totale', '% sul totale', 'Media mensile'].forEach((t, i) => scrivi(sp, i + 1, 1, { v: t, s: 'intestazione' }));
  const mesiTrascorsi = anno < new Date().getFullYear() ? 12 : anno > new Date().getFullYear() ? 1 : new Date().getMonth() + 1;
  let r = 2;
  const righeVoce: number[] = [];
  const totaleAnno = r2(spese.reduce((t, m) => t + m.importo * quotaPersonale(m), 0));
  const rigaTotale = 2 + colonne.length + perMacro.length + 1;
  for (const g of perMacro) {
    const rMacro = r++;
    scrivi(sp, 1, rMacro, { v: g.m, s: 'grassetto' });
    const inizio = r;
    for (const c of g.voci) {
      scrivi(sp, 2, r, c.nome);
      let somma = 0;
      for (let mi = 0; mi < 12; mi++) {
        const cella = rif(pos[mi].col.get(c.id)!, pos[mi].tot);
        const v = fogli[mi].celle.get(cella)?.v as number;
        somma += v;
        scrivi(sp, 3 + mi, r, { f: `'${fogli[mi].nome}'!${cella}`, v, s: 'euro' });
      }
      scrivi(sp, 15, r, { f: `SUM(C${r}:N${r})`, v: r2(somma), s: 'euroGrassetto' });
      scrivi(sp, 16, r, { f: `IF($O$${rigaTotale}=0,0,O${r}/$O$${rigaTotale})`, v: totaleAnno ? somma / totaleAnno : 0, s: 'percentuale' });
      scrivi(sp, 17, r, { f: `O${r}/${mesiTrascorsi}`, v: r2(somma / mesiTrascorsi), s: 'euro' });
      righeVoce.push(r);
      r++;
    }
    for (let k = 3; k <= 15; k++) {
      const col_ = colonna(k);
      const v = [...Array(r - inizio)].reduce((t, _, i) => t + ((sp.celle.get(`${col_}${inizio + i}`)?.v as number) ?? 0), 0);
      scrivi(sp, k, rMacro, { f: `SUM(${col_}${inizio}:${col_}${r - 1})`, v: r2(v), s: 'euroGrassetto' });
    }
    scrivi(sp, 16, rMacro, { f: `IF($O$${rigaTotale}=0,0,O${rMacro}/$O$${rigaTotale})`, v: totaleAnno ? (sp.celle.get(`O${rMacro}`)?.v as number) / totaleAnno : 0, s: 'percentuale' });
  }
  r++;
  scrivi(sp, 1, rigaTotale, { v: 'TOTALE', s: 'grassetto' });
  for (let k = 3; k <= 15; k++) {
    const col_ = colonna(k);
    const v = righeVoce.reduce((t, rr) => t + ((sp.celle.get(`${col_}${rr}`)?.v as number) ?? 0), 0);
    scrivi(sp, k, rigaTotale, { f: righeVoce.map((rr) => `${col_}${rr}`).join('+') || '0', v: r2(v), s: 'euroGrassetto' });
  }
  sp.larghezze = { 1: 16, 2: 20, 15: 12, 16: 11, 17: 12 };
  sp.blocca = { righe: 1, colonne: 2 };

  // ---------- ENTRATE ----------
  const en = nuovoFoglio('ENTRATE');
  const entrate = delAnno.filter((m) => m.tipo === 'entrata');
  const usateE = new Set(entrate.map((m) => m.categoriaId));
  const vociE = ordinate.filter((c) => c.tipo === 'entrata' && (c.attiva || usateE.has(c.id)));
  const nE = vociE.length;
  const cTot = 2 + nE, cSpese = cTot + 1, cContr = cTot + 2, cRisp = cTot + 3, cPerc = cTot + 4;
  vociE.forEach((c, i) => scrivi(en, 2 + i, 1, { v: c.nome, s: 'intestazione' }));
  [['TOT entrate', cTot], ['Spese personali', cSpese], ['Contributi Famiglia', cContr], ['Risparmio', cRisp], ['% risparmio', cPerc]].forEach(([t, c]) => scrivi(en, c as number, 1, { v: t as string, s: 'intestazione' }));
  for (let mi = 0; mi < 12; mi++) {
    const rr = 2 + mi;
    scrivi(en, 1, rr, { v: MESI[mi].toUpperCase(), s: 'grassetto' });
    const delMese = delAnno.filter((m) => Number(m.data.slice(5, 7)) === mi + 1);
    const ce = contoEconomico(delMese, s.categorie, s.conti);
    vociE.forEach((c, i) => { const v = r2(ce.perCategoria.get(c.id) ?? 0); if (v) scrivi(en, 2 + i, rr, { v, s: 'euro' }); });
    scrivi(en, cTot, rr, { f: `SUM(${rif(2, rr)}:${rif(cTot - 1, rr)})`, v: r2(ce.entrate), s: 'euroGrassetto' });
    scrivi(en, cSpese, rr, { f: `'${fogli[mi].nome}'!C${pos[mi].totale}`, v: fogli[mi].celle.get(`C${pos[mi].totale}`)?.v as number, s: 'euro' });
    scrivi(en, cContr, rr, { v: r2(ce.contributiFamiglia), s: 'euro' });
    const risp = r2(ce.entrate - (fogli[mi].celle.get(`C${pos[mi].totale}`)?.v as number) - ce.contributiFamiglia);
    scrivi(en, cRisp, rr, { f: `${rif(cTot, rr)}-${rif(cSpese, rr)}-${rif(cContr, rr)}`, v: risp, s: 'euroGrassetto' });
    scrivi(en, cPerc, rr, { f: `IF(${rif(cTot, rr)}=0,0,${rif(cRisp, rr)}/${rif(cTot, rr)})`, v: ce.entrate ? risp / ce.entrate : 0, s: 'percentuale' });
  }
  scrivi(en, 1, 15, { v: 'TOT', s: 'grassetto' });
  for (let c = 2; c <= cRisp; c++) {
    const v = [...Array(12)].reduce((t, _, i) => t + ((en.celle.get(rif(c, 2 + i))?.v as number) ?? 0), 0);
    scrivi(en, c, 15, { f: `SUM(${rif(c, 2)}:${rif(c, 13)})`, v: r2(v), s: 'euroGrassetto' });
  }
  const totE = en.celle.get(rif(cTot, 15))?.v as number, totR = en.celle.get(rif(cRisp, 15))?.v as number;
  scrivi(en, cPerc, 15, { f: `IF(${rif(cTot, 15)}=0,0,${rif(cRisp, 15)}/${rif(cTot, 15)})`, v: totE ? totR / totE : 0, s: 'percentuale' });
  en.larghezze = Object.fromEntries([[1, 12], ...[...Array(cPerc - 1)].map((_, i) => [i + 2, 13])]);
  en.blocca = { righe: 1, colonne: 1 };

  // ---------- CashFlow ----------
  const cf = nuovoFoglio('CashFlow');
  const g = s.impostazioni.giornoInizioPeriodo;
  const oggiIso = new Date().toISOString().slice(0, 10);
  const flussi = [...Array(12)].map((_, mi) => cashFlow(periodo(anno, mi, g), s.movimenti, s.categorie, s.conti, s.previsioni, oggiIso, s.patrimonio));
  scrivi(cf, 1, 1, { v: `Cash Flow ${anno} · periodi dal ${g} del mese`, s: 'titolo' });
  for (let mi = 0; mi < 12; mi++) {
    const p = periodo(anno, mi, g);
    scrivi(cf, 2 + mi * 2, 2, { v: `${Mese(mi)} (${p.intervallo})`, s: 'intestazione' });
    scrivi(cf, 2 + mi * 2, 3, { v: 'Prev.', s: 'grassetto' });
    scrivi(cf, 3 + mi * 2, 3, { v: 'Cons.', s: 'grassetto' });
  }
  const sezione = (titolo: string, tipo: 'entrate' | 'uscite', da: number) => {
    let rr = da;
    scrivi(cf, 1, rr++, { v: titolo, s: 'intestazione' });
    const nomi = [...new Set(flussi.flatMap((x) => x[tipo].map((y) => y.voce)))];
    for (const voce of nomi) {
      scrivi(cf, 1, rr, voce);
      flussi.forEach((x, mi) => {
        const y = x[tipo].find((z) => z.voce === voce);
        if (y?.previsto) scrivi(cf, 2 + mi * 2, rr, { v: y.previsto, s: 'euro' });
        if (y?.consuntivo) scrivi(cf, 3 + mi * 2, rr, { v: y.consuntivo, s: 'euro' });
      });
      rr++;
    }
    scrivi(cf, 1, rr, { v: `Totale ${tipo}`, s: 'grassetto' });
    for (let c = 2; c <= 25; c++) {
      const v = [...Array(rr - da - 1)].reduce((t, _, i) => t + ((cf.celle.get(rif(c, da + 1 + i))?.v as number) ?? 0), 0);
      scrivi(cf, c, rr, { f: `SUM(${rif(c, da + 1)}:${rif(c, rr - 1)})`, v: r2(v), s: 'euroGrassetto' });
    }
    return rr;
  };
  const rCassa = 4;
  scrivi(cf, 1, rCassa, { v: 'Cassa netta iniziale', s: 'grassetto' });
  flussi.forEach((x, mi) => { if (x.cassaIniziale !== null) { scrivi(cf, 2 + mi * 2, rCassa, { v: r2(x.cassaIniziale), s: 'euro' }); scrivi(cf, 3 + mi * 2, rCassa, { v: r2(x.cassaIniziale), s: 'euro' }); } });
  const rTotE = sezione('ENTRATE', 'entrate', 6);
  const rTotU = sezione('USCITE', 'uscite', rTotE + 2);
  const rFin = rTotU + 2;
  scrivi(cf, 1, rFin, { v: 'Cassa netta finale', s: 'grassetto' });
  flussi.forEach((x, mi) => {
    if (x.cassaIniziale === null) return;
    const cP = 2 + mi * 2, cC = 3 + mi * 2;
    scrivi(cf, cP, rFin, { f: `${rif(cP, rCassa)}+${rif(cP, rTotE)}-${rif(cP, rTotU)}`, v: r2(x.cassaIniziale + x.totali.entrateP - x.totali.usciteP), s: 'euroGrassetto' });
    if (x.cassaFinale !== null) scrivi(cf, cC, rFin, { v: r2(x.cassaFinale), s: 'euroGrassetto' });
  });
  cf.larghezze = { 1: 24 };
  cf.blocca = { righe: 3, colonne: 1 };

  // ---------- Movimenti dell'anno ----------
  const mv = tabellaMovimenti(s, delAnno, 'Movimenti');

  // Nota integrativa: note dei mesi e dei movimenti dell'anno, più quelle generali (istruzioni, conti, categorie).
  const idAnno = new Set(delAnno.map((m) => m.id));
  const note = s.note.filter((n) => !n.eliminato && (
    n.collegamento === 'periodo' ? (n.collegatoA ?? '').startsWith(`${anno}-`) : n.collegamento === 'movimento' ? idAnno.has(n.collegatoA ?? '') : true));
  return creaXlsx([...fogli, sp, en, cf, mv, ...(note.length ? [tabellaNote(s, note)] : [])]);
}

function tabellaNote(s: Stato, note: Nota[]): Foglio {
  const f = nuovoFoglio('Nota integrativa');
  ['Titolo', 'Testo', 'Collegata a', 'Istruzione', 'Ultima modifica'].forEach((t, i) => scrivi(f, i + 1, 1, { v: t, s: 'intestazione' }));
  [...note].sort((a, b) => Number(!!b.fissata) - Number(!!a.fissata) || (a.collegatoA ?? '').localeCompare(b.collegatoA ?? '') || a.creatoIl.localeCompare(b.creatoIl)).forEach((n, i) => {
    const r = i + 2;
    scrivi(f, 1, r, { v: n.titolo, s: 'grassetto' });
    scrivi(f, 2, r, { v: n.testo, s: 'acapo' });
    scrivi(f, 3, r, etichettaCollegamento(n, s, euroVisibile) ?? '');
    scrivi(f, 4, r, n.fissata ? 'sì' : '');
    scrivi(f, 5, r, { v: serieData(n.modificatoIl.slice(0, 10)), s: 'data' });
  });
  f.larghezze = { 1: 28, 2: 70, 3: 34, 4: 10, 5: 14 };
  f.blocca = { righe: 1, colonne: 0 };
  return f;
}

function tabellaMovimenti(s: Stato, movimenti: Movimento[], nome: string): Foglio {
  const f = nuovoFoglio(nome);
  const cat = new Map(s.categorie.map((c) => [c.id, c]));
  const conto = new Map(s.conti.map((c) => [c.id, c.nome]));
  const intest = ['Data', 'Tipo', 'Importo', 'Conto', 'Conto destinazione', 'Macro-categoria', 'Categoria', 'Causale', 'Descrizione', 'Note', 'Comune', 'Quota comune', 'Stato comune', 'Eliminato', 'Id'];
  intest.forEach((t, i) => scrivi(f, i + 1, 1, { v: t, s: 'intestazione' }));
  [...movimenti].sort((a, b) => a.data.localeCompare(b.data)).forEach((m, i) => {
    const r = i + 2, c = m.categoriaId ? cat.get(m.categoriaId) : undefined;
    [
      { v: serieData(m.data), s: 'data' as const }, m.tipo, { v: m.importo, s: 'euro' as const }, conto.get(m.contoId) ?? m.contoId,
      m.contoDestId ? conto.get(m.contoDestId) ?? m.contoDestId : '', c?.macro ?? '', c?.nome ?? '', m.causale ?? '', m.descrizione ?? '', m.note ?? '',
      m.comune ? 'sì' : '', m.comune ? m.quotaComune ?? 1 : '', m.statoComune ?? '', m.eliminato ? 'sì' : '', m.id,
    ].forEach((v, k) => scrivi(f, k + 1, r, v as never));
  });
  f.larghezze = { 1: 11, 2: 10, 3: 11, 4: 18, 5: 18, 6: 14, 7: 20, 8: 16, 9: 28, 10: 28, 15: 30 };
  f.blocca = { righe: 1, colonne: 0 };
  return f;
}

// Tutti i dati dell'app, una scheda per tipo (come il foglio Google).
export function tuttiIDati(s: Stato): Promise<Uint8Array> {
  const tab = (nome: string, righe: Record<string, unknown>[], colonne: string[]) => {
    const f = nuovoFoglio(nome);
    colonne.forEach((c, i) => scrivi(f, i + 1, 1, { v: c, s: 'intestazione' }));
    righe.forEach((o, r) => colonne.forEach((c, i) => {
      const v = o[c];
      if (v === undefined || v === null || v === '') return;
      scrivi(f, i + 1, r + 2, typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 'sì' : 'no') : Array.isArray(v) ? v.join(';') : String(v));
    }));
    f.blocca = { righe: 1, colonne: 0 };
    return f;
  };
  return creaXlsx([
    tabellaMovimenti(s, s.movimenti, 'Movimenti'),
    tab('Conti', s.conti.map((c) => ({ ...c, logoUrl: c.logoUrl ? '(immagine)' : '' })) as never, ['id', 'nome', 'tipo', 'istituto', 'saldoIniziale', 'dataSaldoIniziale', 'contoAddebitoId', 'giornoChiusura', 'giornoAddebito', 'addebitoMeseSuccessivo', 'liquidita', 'nelPatrimonio', 'attivo']),
    tab('Categorie', s.categorie as never, ['id', 'tipo', 'macro', 'nome', 'voceCashFlow', 'attiva', 'ordine']),
    tab('Budget', s.budget.map((b) => ({ id: b.id, anno: b.anno, livello: b.livello, chiave: b.chiave, ...Object.fromEntries(b.mensile.map((v, i) => [MESI[i].slice(0, 3), v])) })), ['id', 'anno', 'livello', 'chiave', ...MESI.map((m) => m.slice(0, 3))]),
    tab('Previsioni', s.previsioni as never, ['periodo', 'voce', 'importo', 'straordinaria', 'data', 'nota']),
    tab('Ricorrenti', s.ricorrenti as never, ['descrizione', 'tipo', 'importo', 'contoId', 'contoDestId', 'categoriaId', 'causale', 'frequenza', 'inizio', 'fine', 'automatica', 'attiva']),
    tabellaNote(s, s.note.filter((n) => !n.eliminato)),
    tab('Patrimonio', s.patrimonio.filter((x) => !x.eliminato).map((x) => ({ ...x, valoreOggi: valore(x), residuoDebito: x.piano ? residuo(x.piano) : '' })) as never,
      ['nome', 'classe', 'tipo', 'piattaforma', 'isin', 'capitale', 'valoreOggi', 'dataValore', 'statoStartup', 'vincolataPer', 'svincolabile', 'chiusa', 'residuoDebito', 'note']),
  ]);
}
