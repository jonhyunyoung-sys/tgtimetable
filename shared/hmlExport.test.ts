import { describe, expect, it } from 'vitest';
import { create2026AssignedState, createInitialState } from './seed2026.ts';
import {
  buildHmlCards,
  createDefaultHmlOptions,
  generateTimetableHml,
} from './hmlExport.ts';
import { generateTimetableHwpx } from './hwpxExport.ts';

function assertValidHmlXml(xml: string) {
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="no" ?>')).toBe(true);
  expect(xml).toContain('<HWPML Style="embed" SubVersion="10.0.0.0" Version="2.91">');
  expect(xml).toContain('<HEAD ');
  expect(xml).toContain('</HEAD>');
  expect(xml).toContain('<BODY><SECTION Id="0">');
  expect(xml).toContain('</SECTION></BODY>');
  expect(xml).toContain('<TAIL>');
  expect(xml.endsWith('</HWPML>')).toBe(true);

  // Unique InstId on all SHAPEOBJECT nodes
  const instIds = [...xml.matchAll(/InstId="(\d+)"/g)].map((m) => m[1]);
  expect(instIds.length).toBeGreaterThan(0);
  expect(new Set(instIds).size).toBe(instIds.length);

  // Balanced table/row/cell tags
  expect((xml.match(/<TABLE /g) ?? []).length).toBe((xml.match(/<\/TABLE>/g) ?? []).length);
  expect((xml.match(/<ROW>/g) ?? []).length).toBe((xml.match(/<\/ROW>/g) ?? []).length);
  expect((xml.match(/<CELL /g) ?? []).length).toBe((xml.match(/<\/CELL>/g) ?? []).length);
}

describe('hmlExport (weektable.hml format)', () => {
  it('exports rooms mode in exact 2x2 (4up) A4 landscape pages', () => {
    const state = createInitialState();
    const opts = createDefaultHmlOptions(state, 'rooms');
    const result = generateTimetableHml(state, opts);

    assertValidHmlXml(result.xml);
    // 9 special rooms + classroom = 10 cards -> ceil(10/4) = 3 pages
    expect(result.cardCount).toBe(10);
    expect(result.pageCount).toBe(3);
    expect(result.filename).toBe('퇴계초_2027_실별_시간표.hml');
    expect(result.xml).toContain('시 간 표');
    expect(result.xml).toContain('2027학년도 1학기');
    expect(result.xml).toContain('초등 과학실1');
    expect(result.xml).toContain('교실 (각 반');
    expect(result.xml).toContain('6-1-과학');
  });

  it('supports master mode (1up + 7 lunch-split rows) and Saturday toggle', () => {
    const state = createInitialState();
    const opts = {
      ...createDefaultHmlOptions(state, 'master'),
      includeSaturday: true,
    };
    const result = generateTimetableHml(state, opts);

    assertValidHmlXml(result.xml);
    expect(result.cardCount).toBe(1);
    expect(result.pageCount).toBe(1);
    expect(result.xml).toContain('4교시(전)');
    expect(result.xml).toContain('4교시(후)');
    expect(result.xml).toContain('토요일');
    expect(result.xml).toContain('과1');
  });

  it('exports teachers and classes modes cleanly with XML escaping', () => {
    const state = create2026AssignedState();
    const tOpts = {
      ...createDefaultHmlOptions(state, 'teachers'),
      layout: '2up' as const,
      title: 'A & B <시간표>',
    };
    const tRes = generateTimetableHml(state, tOpts);

    assertValidHmlXml(tRes.xml);
    expect(tRes.cardCount).toBe(state.teachers.length);
    expect(tRes.pageCount).toBe(Math.ceil(state.teachers.length / 2));
    expect(tRes.xml).toContain('A &amp; B &lt;시간표&gt;');
    expect(tRes.xml).toContain('5과학전담');
    expect(tRes.xml).not.toContain('오현영');
    expect(tRes.xml).not.toContain('하윤진');
    expect(tRes.xml).not.toContain('김옥주');

    const cOpts = createDefaultHmlOptions(state, 'classes');
    const cCards = buildHmlCards(state, cOpts);
    expect(cCards.length).toBeGreaterThan(0);
    const cRes = generateTimetableHml(state, cOpts);
    assertValidHmlXml(cRes.xml);
    expect(cRes.xml).toContain('5학년 1반');
  });

  it('generates valid native .hwpx (OWPML ZIP) with role titles and zero personal names', () => {
    const state = create2026AssignedState();
    const opts = createDefaultHmlOptions(state, 'teachers');
    const hwpx = generateTimetableHwpx(state, opts);

    expect(hwpx.filename).toBe('퇴계초_2026_교사별_시간표.hwpx');
    expect(hwpx.cardCount).toBe(8);
    expect(hwpx.pageCount).toBe(2);
    // ZIP local file header signature PK\x03\x04
    expect(hwpx.bytes[0]).toBe(0x50);
    expect(hwpx.bytes[1]).toBe(0x4b);
    expect(hwpx.bytes[2]).toBe(0x03);
    expect(hwpx.bytes[3]).toBe(0x04);
    // First entry must be uncompressed 'mimetype' = 'application/hwp+zip'
    const headStr = new TextDecoder().decode(hwpx.bytes.slice(0, 80));
    expect(headStr).toContain('mimetype');
    expect(headStr).toContain('application/hwp+zip');

    // Exact 8 role names present, zero personal names
    for (const role of ['4과학전담', '5과학전담', '6과학전담', '6학폭경감', '5체육전담', '6체육전담', '스강1', '스강2']) {
      expect(hwpx.sectionXml).toContain(role);
    }
    for (const legacy of ['하윤진', '오현영', '윤원진', '김옥주', '이동화', '정문기', '한규리', '김현수']) {
      expect(hwpx.sectionXml).not.toContain(legacy);
    }
  });
});
