import { describe, it, expect } from 'vitest';
import { buildCsvContent } from '../reportCsv';
import { parseAccountingSpreadsheetText } from '../payrollCsv';

describe('Universal report CSV exporter & dynamic timesheet parser', () => {
  it('builds UTF-8 BOM CSV with formula-injection protection and custom formatters', () => {
    const csv = buildCsvContent(
      [
        { key: 'code', label: 'Mã NV' },
        { key: 'notes', label: 'Ghi chú' },
        { key: 'amount', label: 'Số tiền', formatter: (v) => `${Number(v).toLocaleString('en-US')} VND` }
      ],
      [
        { code: 'EMP-001', notes: '=cmd|calc', amount: 2500000 },
        { code: 'EMP-002', notes: 'Bù trực, đêm 1', amount: 1500000 }
      ]
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=cmd|calc");
    expect(csv).toContain('"Bù trực, đêm 1"');
    expect(csv).toContain('"2,500,000 VND"');
  });

  it('applies dynamic PayrollDynamicConfig parameters when parsing timesheet CSV', () => {
    const csv = [
      'staff_id,total_work_hours,approved_overtime_hours,night_shifts,on_call_shifts,surge_shifts,kpi_grade',
      'EMP-DOC-001,160,10,2,1,1,A'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(csv, 'CALCULATED', {
      default_base_hourly_rate: 150000,
      night_shift_multiplier: 0.4,
      overtime_multiplier: 2.0,
      default_on_call_allowance: 300000,
      default_surge_allowance: 400000,
      kpi_bonus_grade_a: 3500000,
      social_insurance_rate: 0.1,
      personal_tax_deduction: 15000000,
      tax_rate: 0.05
    });

    expect(res.errors).toEqual([]);
    expect(res.sourceKind).toBe('TIMESHEET');
    expect(res.rows).toHaveLength(1);
    const row = res.rows[0];
    // 160 * 150,000 = 24,000,000
    expect(row.base_pay).toBe(24000000);
    // 2 * 8 * 150,000 * 0.4 = 960,000
    expect(row.night_differential).toBe(960000);
    // 10 * 150,000 * 2.0 = 3,000,000
    expect(row.overtime_pay).toBe(3000000);
    // 1*300k + 1*400k = 700,000
    expect(row.on_call_allowance).toBe(700000);
    expect(row.kpi_bonus).toBe(3500000);
    expect(row.social_insurance).toBe(2400000);
  });
});
