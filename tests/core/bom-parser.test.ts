import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  buildBomRows,
  detectColumnMapping,
  parseBomBuffer
} from '../../src/core/bom-parser'

describe('bom-parser', () => {
  it('test_parses_standard_kicad_csv', () => {
    const csv = [
      'Designator,Value,Footprint,MPN,Quantity',
      'R1,10k,0603,RC0603FR-0710KL,5',
      'C1,100nF,0603,,10'
    ].join('\n')

    const parsed = parseBomBuffer(Buffer.from(csv, 'utf8'), 'kicad-bom.csv')

    expect(parsed.needsManualMapping).toBe(false)
    expect(parsed.headers).toEqual([
      'Designator',
      'Value',
      'Footprint',
      'MPN',
      'Quantity'
    ])
    expect(parsed.detectedMapping).toEqual({
      designatorCol: 'Designator',
      valueCol: 'Value',
      footprintCol: 'Footprint',
      mpnCol: 'MPN',
      qtyCol: 'Quantity'
    })

    const rows = buildBomRows(parsed.rawRows, parsed.detectedMapping)
    expect(rows).toHaveLength(2)

    expect(rows[0]).toMatchObject({
      designator: 'R1',
      rawName: '',
      value: '10k',
      footprint: '0603',
      mpn: 'RC0603FR-0710KL',
      query: 'RC0603FR-0710KL',
      bomQty: 5,
      packSize: 1,
      orderQty: 5,
      matchStatus: 'pending',
      selectedProduct: null,
      candidatesByShop: {},
      pushStatus: 'unpushed',
      confirmedByUser: false
    })
    expect(rows[0].id).toBeTruthy()

    expect(rows[1]).toMatchObject({
      designator: 'C1',
      rawName: '',
      value: '100nF',
      footprint: '0603',
      mpn: '',
      query: '100nF 0603',
      bomQty: 10,
      packSize: 1,
      orderQty: 10,
      matchStatus: 'pending',
      selectedProduct: null,
      candidatesByShop: {},
      pushStatus: 'unpushed',
      confirmedByUser: false
    })
    expect(rows[1].id).toBeTruthy()
    expect(rows[1].id).not.toBe(rows[0].id)
  })

  it('test_parses_utf8_bom_and_vietnamese_headers', () => {
    const csv =
      '\uFEFF' +
      [
        'STT,Tên linh kiện,Kiểu chân,Số lượng',
        '1,Điện trở 10k,0805,20',
        ',,,',
        '2,Tụ gốm 100nF,0603,15',
        ''
      ].join('\r\n')

    const parsed = parseBomBuffer(Buffer.from(csv, 'utf8'), 'bom-vn.csv')

    expect(parsed.needsManualMapping).toBe(false)
    expect(parsed.headers).toEqual([
      'STT',
      'Tên linh kiện',
      'Kiểu chân',
      'Số lượng'
    ])
    expect(parsed.detectedMapping).toMatchObject({
      nameCol: 'Tên linh kiện',
      footprintCol: 'Kiểu chân',
      qtyCol: 'Số lượng'
    })

    const rows = buildBomRows(parsed.rawRows, parsed.detectedMapping)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      rawName: 'Điện trở 10k',
      footprint: '0805',
      query: 'Điện trở 10k 0805',
      bomQty: 20,
      orderQty: 20
    })
    expect(rows[1]).toMatchObject({
      rawName: 'Tụ gốm 100nF',
      footprint: '0603',
      query: 'Tụ gốm 100nF 0603',
      bomQty: 15,
      orderQty: 15
    })
  })

  it('test_parses_xlsx_workbook_buffer', () => {
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Comment', 'Footprint', 'Qty', 'Designator'],
      ['STM32F103C8T6', 'LQFP-48', 2, 'U1'],
      ['AMS1117-3.3', 'SOT-223', 3, 'U2']
    ])
    XLSX.utils.book_append_sheet(workbook, sheet, 'BOM')
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer

    const parsed = parseBomBuffer(buffer, 'altium.xlsx')

    expect(parsed.needsManualMapping).toBe(false)
    expect(parsed.detectedMapping).toMatchObject({
      valueCol: 'Comment',
      footprintCol: 'Footprint',
      qtyCol: 'Qty',
      designatorCol: 'Designator'
    })

    const rows = buildBomRows(parsed.rawRows, parsed.detectedMapping)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      designator: 'U1',
      value: 'STM32F103C8T6',
      footprint: 'LQFP-48',
      query: 'STM32F103C8T6 LQFP-48',
      bomQty: 2,
      orderQty: 2
    })
    expect(rows[1]).toMatchObject({
      designator: 'U2',
      value: 'AMS1117-3.3',
      footprint: 'SOT-223',
      query: 'AMS1117-3.3 SOT-223',
      bomQty: 3,
      orderQty: 3
    })
  })

  it('test_flags_ambiguous_headers_for_manual_mapping', () => {
    const csv = ['ColA,ColB,ColC', 'NE555,DIP-8,4'].join('\n')

    const parsed = parseBomBuffer(Buffer.from(csv, 'utf8'), 'custom.csv')
    expect(parsed.needsManualMapping).toBe(true)

    const detection = detectColumnMapping(['ColA', 'ColB', 'ColC'])
    expect(detection.needsManualMapping).toBe(true)

    const rows = buildBomRows(parsed.rawRows, {
      nameCol: 'ColA',
      footprintCol: 'ColB',
      qtyCol: 'ColC'
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      rawName: 'NE555',
      footprint: 'DIP-8',
      query: 'NE555 DIP-8',
      bomQty: 4,
      orderQty: 4
    })
  })

  it('test_defaults_invalid_or_missing_qty_to_1', () => {
    const csv = [
      'Designator,Value,Footprint,Quantity',
      'R1,1k,0603,',
      'R2,2k,0603,N/A',
      'R3,3k,0603,0',
      'R4,4k,0603,-3'
    ].join('\n')

    const parsed = parseBomBuffer(Buffer.from(csv, 'utf8'), 'qty-edge.csv')
    const rows = buildBomRows(parsed.rawRows, parsed.detectedMapping)

    expect(rows).toHaveLength(4)
    for (const row of rows) {
      expect(row.bomQty).toBe(1)
      expect(row.orderQty).toBe(1)
    }
  })
})
