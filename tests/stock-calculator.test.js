import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSmartbox,
  pickStock,
  buildRows,
  changeToBase,
} from '../tools/stock-calculator/script.js';

test('parseSmartbox keeps only SH/SZ A shares and decodes names', () => {
  const raw = [
    'sz~000001~\\u5e73\\u5b89\\u94f6\\u884c~payh~GP-A',
    'hk~01833~\\u5e73\\u5b89\\u597d\\u533b\\u751f~pahys~GP',
    'jj~014283~\\u534e\\u590f\\u57fa\\u91d1~hxbj~KJ-CX',
  ].join('^');
  assert.deepEqual(parseSmartbox(raw), [
    { market: 'sz', code: '000001', name: '平安银行', secid: 'sz000001' },
  ]);
});

test('parseSmartbox handles empty and no-result responses', () => {
  assert.deepEqual(parseSmartbox(''), []);
  assert.deepEqual(parseSmartbox('N'), []);
});

test('pickStock prefers an exact name or code match', () => {
  const stocks = [
    { name: '平安银行', code: '000001' },
    { name: '中国平安', code: '601318' },
  ];
  assert.equal(pickStock(stocks, '中国平安').code, '601318');
  assert.equal(pickStock(stocks, '601318').name, '中国平安');
  assert.equal(pickStock(stocks, '平安').name, '平安银行');
  assert.equal(pickStock([], '平安'), null);
});

test('buildRows keeps all rows and computes daily percentages', () => {
  const rows = [
    ['2026-01-01', '100', '100'],
    ['2026-01-02', '110', '110'],
    ['2026-01-05', '99', '99'],
    ['2026-01-06', '108.9', '108.9'],
  ];
  const result = buildRows(rows);

  assert.equal(result.length, 4);
  assert.equal(result[0].dayPct, null);
  assert.equal(result[1].dayPct, 10);
  assert.ok(Math.abs(result[2].dayPct - -10) < 1e-9);
  assert.ok(Math.abs(result[3].dayPct - 10) < 1e-9);
});

test('changeToBase computes the change from a close to the baseline close', () => {
  assert.equal(changeToBase(100, 110), 10);
  assert.ok(Math.abs(changeToBase(110, 100) - -9.090909090909092) < 1e-9);
  assert.equal(changeToBase(100, 0), null);
  assert.equal(changeToBase(0, 100), null);
});

test('buildRows handles short history and invalid closes', () => {
  assert.deepEqual(buildRows([]), []);
  assert.deepEqual(buildRows([['2026-01-01', '', 'bad']]), []);

  const single = buildRows([['2026-01-01', '100', '100']]);
  assert.equal(single.length, 1);
  assert.equal(single[0].dayPct, null);
});
