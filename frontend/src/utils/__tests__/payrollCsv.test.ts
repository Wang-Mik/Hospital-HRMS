import { describe, it, expect } from 'vitest';
import {
  parseAccountingSpreadsheetText,
  parseVietnameseNumber
} from '../payrollCsv';

describe('payrollCsv parser & import safeguards', () => {
  it('parses standard UTF-8 BOM template CSV and skips Vietnamese Row 2 description', () => {
    const csv = [
      '\uFEFFstaff_id,base_pay,night_differential,overtime_pay,on_call_allowance,surgery_allowance,kpi_bonus,social_insurance,tax_deductions,other_deductions,net_pay,notes',
      'Mã nhân viên,Lương cơ bản (VND),Phụ cấp trực đêm (VND),Tiền tăng ca / vượt trực (VND),Phụ cấp thường trực 24/24 (VND),Phụ cấp phẫu thuật thủ thuật (VND),Thưởng KPI / thu nhập tăng thêm (VND),Khấu trừ bảo hiểm bắt buộc (VND),Thuế TNCN (VND),Khấu trừ khác (VND),Thực lĩnh (VND),Ghi chú đối soát',
      'EMP-DOC-001,18000000,2400000,1600000,1200000,3500000,2000000,1890000,610000,0,26200000,Bang luong TCKT'
    ].join('\r\n');

    const res = parseAccountingSpreadsheetText(csv, 'CALCULATED');
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({
      staff_id: 'EMP-DOC-001',
      base_pay: 18000000,
      night_differential: 2400000,
      overtime_pay: 1600000,
      on_call_allowance: 1200000,
      surgery_allowance: 3500000,
      kpi_bonus: 2000000,
      social_insurance: 1890000,
      tax_deductions: 610000,
      other_deductions: 0,
      net_pay: 26200000,
      notes: 'Bang luong TCKT'
    });
  });

  it('handles Excel regional semicolon delimiter and Vietnamese/European decimal numbers (18.000.000,00)', () => {
    const csv = [
      'staff_id;base_pay;night_differential;overtime_pay;on_call_allowance;surgery_allowance;kpi_bonus;social_insurance;tax_deductions;other_deductions;net_pay;notes',
      'Mã nhân viên;Lương cơ bản (VND);Phụ cấp đêm;Tăng ca;Trực 24/24;Phẫu thuật;KPI;BHXH;Thuế;Khác;Thực lĩnh;Ghi chú',
      'EMP-DOC-001;18.000.000,00;2.400.000 VNĐ;1,600,000;1 200 000 đ;3.500.000;2000000;1890000;610000;-;;"Tăng ca, trực đêm"'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(csv, 'CALCULATED');
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].base_pay).toBe(18000000);
    expect(res.rows[0].night_differential).toBe(2400000);
    expect(res.rows[0].overtime_pay).toBe(1600000);
    expect(res.rows[0].on_call_allowance).toBe(1200000);
    expect(res.rows[0].surgery_allowance).toBe(3500000);
    expect(res.rows[0].other_deductions).toBe(0);
    expect(res.rows[0].net_pay).toBe(26200000);
    expect(res.rows[0].notes).toBe('Tăng ca, trực đêm');
  });

  it('handles Vietnamese-only headers when HR deletes Row 1 technical keys', () => {
    const csv = [
      'Mã nhân viên,Lương cơ bản (VND),Phụ cấp trực đêm (VND),Thưởng KPI (VND),Thực lĩnh (VND)',
      'EMP-NUR-001,13500000,1600000,1000000,16100000'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(csv, 'CALCULATED');
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].staff_id).toBe('EMP-NUR-001');
    expect(res.rows[0].base_pay).toBe(13500000);
    expect(res.rows[0].night_differential).toBe(1600000);
    expect(res.rows[0].kpi_bonus).toBe(1000000);
    expect(res.rows[0].net_pay).toBe(16100000);
  });

  it('auto-computes payroll slips when HR uploads an exported Timesheet & KPI CSV', () => {
    const timesheetCsv = [
      'staff_id,staff_name,department_code,department_name,role,base_hourly_rate,tax_tier,total_work_hours,approved_overtime_hours,night_shifts,on_call_shifts,surge_shifts,approved_leave_days,late_count,kpi_score,kpi_grade',
      'Mã nhân viên,Họ và tên,Mã khoa phòng,Tên khoa phòng,Chức danh,Đơn giá giờ cơ bản (VND),Bậc thuế TNCN,Tổng giờ làm thực tế,Giờ vượt trực đã duyệt,Số ca trực đêm,Số ca thường trực,Số ca điều động khẩn,Số ngày nghỉ phép đã duyệt,Số lần đi trễ,Điểm KPI tháng,Xếp loại KPI',
      'EMP-DOC-001,BS Nguyen Van A,DEP-EMERG,Khoa Cap Cuu,DOCTOR,100000,TIER_1,160,10,2,1,0,0,0,92,A'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(timesheetCsv, 'CALCULATED');
    expect(res.errors).toEqual([]);
    expect(res.sourceKind).toBe('TIMESHEET');
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({
      staff_id: 'EMP-DOC-001',
      base_pay: 16000000,
      night_differential: 480000,
      overtime_pay: 1500000,
      on_call_allowance: 200000,
      kpi_bonus: 2000000,
      social_insurance: 1680000,
      tax_deductions: 750000,
      net_pay: 17750000
    });
  });

  it('falls back to default 100,000 VND hourly rate when Timesheet CSV exports base_hourly_rate = 0', () => {
    const timesheetCsv = [
      'staff_id,base_hourly_rate,total_work_hours,approved_overtime_hours,night_shifts',
      'EMP-NUR-002,0,80,4,1'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(timesheetCsv, 'CALCULATED');
    expect(res.errors).toEqual([]);
    expect(res.sourceKind).toBe('TIMESHEET');
    expect(res.rows[0]).toMatchObject({
      staff_id: 'EMP-NUR-002',
      base_pay: 8000000,
      night_differential: 240000,
      overtime_pay: 600000,
      social_insurance: 840000,
      tax_deductions: 0,
      net_pay: 8000000
    });
  });

  it('flags invalid non-numeric money cells instead of turning shifted columns into 0', () => {
    const shiftedCsv = [
      'staff_id,base_pay,night_differential',
      'EMP-DOC-001,BS Nguyen Van A,2400000'
    ].join('\n');

    const res = parseAccountingSpreadsheetText(shiftedCsv, 'CALCULATED');
    expect(res.rows).toHaveLength(0);
    expect(res.errors[0]).toContain('base_pay');
  });

  it('normalizes mixed regional currency formats in parseVietnameseNumber', () => {
    expect(parseVietnameseNumber('18.000.000,00')).toBe(18000000);
    expect(parseVietnameseNumber('18,000,000.50')).toBe(18000000.5);
    expect(parseVietnameseNumber('15 000 000 VNĐ')).toBe(15000000);
    expect(parseVietnameseNumber("'12000000")).toBe(12000000);
  });
});
