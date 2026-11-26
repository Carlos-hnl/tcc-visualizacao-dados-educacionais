// compare.js — Painel "4. Comparar grupos".
//
// Pedido do orientador (feedback por e-mail): "seria fundamental permitir a
// comparação entre diferentes conjuntos (por município por ex.) para tornar
// o sistema mais completo" + "ter como visualizar duas visualizações ao
// mesmo tempo". Este painel deixa escolher até 4 grupos (município ou UF) e
// renderiza um cartão por grupo, lado a lado, cada um com os mesmos filtros
// globais (etapa/rede/localização/INSE) e a mesma variável de análise do
// Nível 2 — só a geografia muda por grupo.

import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7/+esm';
import { query, TODAS_UFS } from './data.js';
import * as Q from './queries.js';
import { fmtN, fmtIdeb } from './ui.js';

const GROUP_COLORS = ['#3b6fd4', '#c98a2c', '#1a8f7d', '#8750b5'];
const MAX_GROUPS = 4;

let level = 'municipio'; // 'municipio' | 'uf'
let groups = []; // { id, level, uf, municipio, label, color }
let nextId = 1;
let latestArgs = null; // { state, xVarMeta, axisDomain } — guardado p/ re-render ao adicionar/remover grupo

function escapeHtml(s) { return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

function groupKey(g) {
  return g.level === 'uf' ? `uf:${g.uf}` : `municipio:${g.municipio}|${g.uf}`;
}

function nextColor() {
  const used = new Set(groups.map((g) => g.color));
  return GROUP_COLORS.find((c) => !used.has(c)) || GROUP_COLORS[groups.length % GROUP_COLORS.length];
}

export function initCompare() {
  const levelToggle = document.getElementById('compare-level-toggle');
  const input = document.getElementById('compare-search-input');

  levelToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-level]');
    if (!btn) return;
    level = btn.dataset.level;
    [...levelToggle.children].forEach((b) => b.classList.toggle('active', b === btn));
    input.value = '';
    hideSuggestions();
    updateInputPlaceholder();
  });

  input.addEventListener('input', debounceLocal(() => onSearchInput(input.value), 250));
  input.addEventListener('focus', () => { if (input.value.trim()) onSearchInput(input.value); });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.compare-search-wrap')) hideSuggestions();
  });

  updateInputPlaceholder();
  renderGroups();
}

function debounceLocal(fn, wait) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

function updateInputPlaceholder() {
  const input = document.getElementById('compare-search-input');
  if (groups.length >= MAX_GROUPS) {
    input.placeholder = `Máximo de ${MAX_GROUPS} grupos`;
    input.disabled = true;
  } else {
    input.disabled = false;
    input.placeholder = level === 'municipio' ? 'Digite o nome do município…' : 'Digite a sigla ou o nome da UF…';
  }
}

async function onSearchInput(raw) {
  const term = raw.trim();
  if (!term) { hideSuggestions(); return; }
  if (level === 'uf') {
    const t = term.toLowerCase();
    const matches = TODAS_UFS.filter((uf) => uf.toLowerCase().startsWith(t)).slice(0, 12);
    showSuggestions(matches.map((uf) => ({ label: uf, level: 'uf', uf, municipio: null })));
  } else {
    try {
      const rows = await query(Q.municipioSuggestQuery(term));
      showSuggestions(rows.map((r) => ({
        label: `${r.no_municipio} (${r.sg_uf})`, level: 'municipio', municipio: r.no_municipio, uf: r.sg_uf,
      })));
    } catch (err) {
      console.error('[compare] sugestão de município', err);
    }
  }
}

function showSuggestions(items) {
  const box = document.getElementById('compare-suggestions');
  if (!items.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.innerHTML = items.map((it, i) => `<button type="button" class="compare-suggestion-item" data-idx="${i}">${escapeHtml(it.label)}</button>`).join('');
  box.hidden = false;
  [...box.children].forEach((btn, i) => btn.addEventListener('click', () => addGroup(items[i])));
}

function hideSuggestions() {
  const box = document.getElementById('compare-suggestions');
  box.hidden = true;
  box.innerHTML = '';
}

function addGroup(opt) {
  if (groups.length >= MAX_GROUPS) return;
  const candidate = { id: nextId++, level: opt.level, uf: opt.uf, municipio: opt.municipio, label: opt.label, color: nextColor() };
  if (groups.some((g) => groupKey(g) === groupKey(candidate))) { hideSuggestions(); return; }
  groups.push(candidate);
  document.getElementById('compare-search-input').value = '';
  hideSuggestions();
  renderGroups();
  if (latestArgs) refreshCompare(latestArgs.state, latestArgs.xVarMeta, latestArgs.axisDomain);
}

function removeGroup(id) {
  groups = groups.filter((g) => g.id !== id);
  renderGroups();
  if (latestArgs) refreshCompare(latestArgs.state, latestArgs.xVarMeta, latestArgs.axisDomain);
}

function renderGroups() {
  const container = document.getElementById('compare-groups');
  const emptyHint = document.getElementById('compare-empty-hint');
  const footnote = document.getElementById('compare-footnote');
  container.innerHTML = '';
  emptyHint.hidden = groups.length > 0;
  footnote.hidden = groups.length === 0;
  groups.forEach((g) => {
    const card = document.createElement('div');
    card.className = 'compare-card';
    card.style.setProperty('--group-color', g.color);
    card.dataset.id = g.id;
    card.innerHTML = `
      <div class="compare-card-header">
        <span class="compare-card-dot" aria-hidden="true"></span>
        <h3>${escapeHtml(g.label)}</h3>
        <button class="compare-remove-btn" type="button" aria-label="Remover ${escapeHtml(g.label)} da comparação">×</button>
      </div>
      <div class="compare-stats-row">
        <div class="cstat"><span class="cstat-value" data-field="n">—</span><span class="cstat-label">Escolas</span></div>
        <div class="cstat"><span class="cstat-value" data-field="media">—</span><span class="cstat-label">Ideb médio</span></div>
        <div class="cstat"><span class="cstat-value" data-field="max">—</span><span class="cstat-label">Máximo</span></div>
        <div class="cstat"><span class="cstat-value" data-field="min">—</span><span class="cstat-label">Mínimo</span></div>
      </div>
      <svg class="compare-chart" viewBox="0 0 300 160" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Ideb em função da variável de análise em ${escapeHtml(g.label)}"></svg>
    `;
    card.querySelector('.compare-remove-btn').addEventListener('click', () => removeGroup(g.id));
    container.appendChild(card);
  });
  updateInputPlaceholder();
}

function chartMessage(svgEl, text, color = 'var(--ink-faint)') {
  const svg = d3.select(svgEl);
  svg.selectAll('*').remove();
  svg.append('text')
    .attr('x', 150).attr('y', 80).attr('text-anchor', 'middle')
    .attr('font-size', 11).attr('fill', color)
    .text(text);
}

// Chamado pelo main.js toda vez que os filtros globais ou a variável de
// análise do Nível 2 mudam — não só quando grupos são adicionados/removidos.
export async function refreshCompare(state, xVarMeta, axisDomain) {
  latestArgs = { state, xVarMeta, axisDomain };
  if (groups.length === 0) return;
  await Promise.all(groups.map((g) => refreshGroupCard(g, state, xVarMeta, axisDomain)));
}

async function refreshGroupCard(g, state, xVarMeta, axisDomain) {
  const card = document.querySelector(`.compare-card[data-id="${g.id}"]`);
  if (!card) return;
  const geo = g.level === 'uf' ? { level: 'uf', uf: g.uf } : { level: 'municipio', municipio: g.municipio, uf: g.uf };
  const svg = card.querySelector('.compare-chart');

  try {
    const [summary] = await query(Q.compareSummaryQuery(state, geo));
    card.querySelector('[data-field="n"]').textContent = fmtN(summary?.n ?? 0);
    card.querySelector('[data-field="media"]').textContent = fmtIdeb(summary?.ideb_medio);
    card.querySelector('[data-field="max"]').textContent = fmtIdeb(summary?.ideb_max);
    card.querySelector('[data-field="min"]').textContent = fmtIdeb(summary?.ideb_min);

    if (!summary || !summary.n) {
      chartMessage(svg, 'Sem escolas neste grupo com os filtros atuais.');
      return;
    }

    if (xVarMeta.type === 'continua') {
      if (!axisDomain) {
        chartMessage(svg, 'Sem dados desta variável no contexto atual.');
        return;
      }
      const [lo, hi] = axisDomain;
      // Menos faixas que no Nível 2 (lá são 10, com milhares de escolas no
      // contexto) — grupos de comparação (sobretudo município) costumam ter
      // só dezenas de escolas, então 10 faixas deixaria metade vazia só por
      // causa do tamanho da amostra, não por um padrão real nos dados.
      const nBins = 6;
      const bins = await query(Q.compareTrendQuery(state, geo, xVarMeta.id, lo, hi, nBins));
      renderMiniTrend(svg, bins, g.color, xVarMeta.label, axisDomain, nBins);
    } else {
      const cats = await query(Q.compareCategoryQuery(state, geo, xVarMeta.id));
      renderMiniBars(svg, cats, g.color, xVarMeta.label);
    }
  } catch (err) {
    console.error('[compare] grupo', g.label, err);
    chartMessage(svg, 'Erro ao consultar este grupo.', 'var(--negative)');
  }
}

// Mini "Ideb médio por faixa" (mesma lógica do Nível 2, versão compacta) —
// eixo Y sempre 0–10 (escala do Ideb) e eixo X sempre o MESMO axisDomain
// compartilhado entre todos os grupos (não o extent dos dados deste grupo),
// para os cartões ficarem de fato comparáveis entre si.
//
// Posição de cada ponto no eixo X vem do CENTRO da faixa (índice do bin),
// não da média real dos valores ali dentro (x_medio pode ser null numa
// faixa sem escola, e mesmo quando não é, usar o centro garante que todo
// grupo tem as mesmas 10 posições possíveis no eixo — só muda quais delas
// têm ponto desenhado). `d3.line().defined()` pula as faixas vazias,
// deixando um buraco na linha em vez de inventar um valor.
function renderMiniTrend(svgEl, bins, color, xLabel, axisDomain, nBins) {
  const svg = d3.select(svgEl);
  svg.selectAll('*').remove();
  const w = 300, h = 160, m = { top: 10, right: 10, bottom: 26, left: 28 };
  const [lo, hi] = axisDomain;
  const span = hi > lo ? hi - lo : 1;
  const binCenter = (faixa) => lo + (faixa + 0.5) / nBins * span;

  if (!bins.some((b) => b.ideb_medio != null)) {
    chartMessage(svgEl, 'Sem dados suficientes para esta variável neste grupo.');
    return;
  }

  const x = d3.scaleLinear().domain([lo, hi]).range([m.left, w - m.right]);
  const y = d3.scaleLinear().domain([0, 10]).range([h - m.bottom, m.top]);

  svg.append('g').attr('class', 'compare-axis')
    .attr('transform', `translate(0,${h - m.bottom})`)
    .call(d3.axisBottom(x).ticks(4).tickSize(3));
  svg.append('g').attr('class', 'compare-axis')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(3));

  const line = d3.line()
    .defined((b) => b.ideb_medio != null)
    .x((b) => x(binCenter(b.faixa)))
    .y((b) => y(b.ideb_medio))
    .curve(d3.curveMonotoneX);
  svg.append('path').datum(bins).attr('fill', 'none').attr('stroke', color).attr('stroke-width', 2.5).attr('d', line);
  svg.selectAll('circle').data(bins.filter((b) => b.ideb_medio != null)).join('circle')
    .attr('cx', (b) => x(binCenter(b.faixa))).attr('cy', (b) => y(b.ideb_medio)).attr('r', 3).attr('fill', color);

  svg.append('text').attr('x', w - m.right).attr('y', 11).attr('text-anchor', 'end')
    .attr('class', 'compare-chart-label').text(xLabel);
}

// Mini comparação Possui/Não possui para variável binária — mesma leitura
// do strip-plot do Nível 2, mas resumida a duas barras (média de Ideb por
// categoria), já que o cartão é pequeno demais para pontos individuais.
function renderMiniBars(svgEl, cats, color, xLabel) {
  const svg = d3.select(svgEl);
  svg.selectAll('*').remove();
  const w = 300, h = 160, m = { top: 10, right: 10, bottom: 26, left: 28 };
  const byCat = new Map(cats.map((c) => [c.categoria, c]));
  const data = [0, 1].map((c) => ({ categoria: c, row: byCat.get(c) || null }));

  if (data.every((d) => !d.row)) {
    chartMessage(svgEl, 'Sem dados suficientes para esta variável neste grupo.');
    return;
  }

  const x = d3.scaleBand().domain(['0', '1']).range([m.left, w - m.right]).padding(0.38);
  const y = d3.scaleLinear().domain([0, 10]).range([h - m.bottom, m.top]);

  svg.append('g').attr('class', 'compare-axis')
    .attr('transform', `translate(0,${h - m.bottom})`)
    .call(d3.axisBottom(x).tickFormat((d) => (d === '0' ? 'Não possui' : 'Possui')));
  svg.append('g').attr('class', 'compare-axis')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(4));

  svg.selectAll('rect').data(data).join('rect')
    .attr('x', (d) => x(String(d.categoria)))
    .attr('width', x.bandwidth())
    .attr('y', (d) => (d.row ? y(d.row.ideb_medio) : y(0)))
    .attr('height', (d) => (d.row ? (h - m.bottom) - y(d.row.ideb_medio) : 0))
    .attr('fill', color)
    .attr('opacity', (d) => (d.categoria === 0 ? 0.55 : 1));

  svg.selectAll('text.val').data(data.filter((d) => d.row)).join('text').attr('class', 'val')
    .attr('x', (d) => x(String(d.categoria)) + x.bandwidth() / 2)
    .attr('y', (d) => y(d.row.ideb_medio) - 5)
    .attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', 'var(--ink)')
    .text((d) => fmtIdeb(d.row.ideb_medio));

  svg.append('text').attr('x', w - m.right).attr('y', 11).attr('text-anchor', 'end')
    .attr('class', 'compare-chart-label').text(xLabel);
}
