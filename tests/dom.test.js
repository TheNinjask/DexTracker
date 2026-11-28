// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { el, dataTable, pct, needsCors } from '../src/dom.js';

describe('needsCors', () => {
  it('is true only for Bulbagarden, the host that sends CORS headers', () => {
    expect(needsCors('https://archives.bulbagarden.net/media/upload/x.png')).toBe(true);
    expect(needsCors('https://www.serebii.net/x.png')).toBe(false);
    expect(needsCors('https://cdn2.steamgriddb.com/x.png')).toBe(false);
    expect(needsCors('tools/gen4/x.png')).toBe(false); // relative = same origin
    expect(needsCors('')).toBe(false);
  });
});

describe('el', () => {
  it('sets class, dataset, listeners and skips null children', () => {
    let clicked = 0;
    const node = el('button', { class: 'btn', dataset: { tab: 'box' }, onclick: () => clicked++ }, [
      'Hi', null, false, el('span', {}, '!'),
    ]);
    expect(node.className).toBe('btn');
    expect(node.dataset.tab).toBe('box');
    expect(node.textContent).toBe('Hi!');
    node.click();
    expect(clicked).toBe(1);
  });
});

describe('dataTable', () => {
  it('stamps data-label from the header so rows can reflow into cards', () => {
    const t = dataTable(['OT', 'TID'], [['Ash', { v: '', c: 'mono' }]]);
    const tds = t.querySelectorAll('td');
    expect(tds[0].dataset.label).toBe('OT');
    expect(tds[1].dataset.label).toBe('TID');
    expect(tds[1].childNodes.length).toBe(0); // empty → td:empty can hide it
  });
});

describe('pct', () => {
  it('rounds to one decimal and guards a zero total', () => {
    expect(pct(1, 3)).toBe('33.3%');
    expect(pct(0, 0)).toBe('0%');
  });
});
