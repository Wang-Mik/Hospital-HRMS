import { jest } from '@jest/globals';

jest.mock('../src/db.js', () => ({
  __esModule: true,
  default: {
    query: jest.fn(),
    execute: jest.fn(),
    getConnection: jest.fn()
  },
  testConnection: jest.fn().mockResolvedValue(true)
}));

import pool from '../src/db.js';
import { shiftService } from '../src/services/shiftService.js';
import {
  optimizeClinicalRoster,
  verifyRosterInvariants,
  isStaffLicensedOnDate
} from '../src/services/rosterOptimizerService.js';

describe('Partial-Window CCHN Expiry & Overnight Guard', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('isStaffLicensedOnDate checks both shift start date and shift end date', () => {
    const doc = {
      employee_code: 'DOC-EXP',
      verified_license_count: 1,
      license_expiration_date: '2027-01-07'
    };

    // Daytime shift finishing on expiry date is valid
    expect(isStaffLicensedOnDate(doc, '2027-01-07', '2027-01-07')).toBe(true);
    // Overnight night shift ending on 2027-01-08 crosses past expiry date -> blocked
    expect(isStaffLicensedOnDate(doc, '2027-01-07', '2027-01-08')).toBe(false);
    // Shift starting after expiry date -> blocked
    expect(isStaffLicensedOnDate(doc, '2027-01-08', '2027-01-08')).toBe(false);
    // Two-arg call remains backward compatible
    expect(isStaffLicensedOnDate(doc, '2027-01-07')).toBe(true);
    expect(isStaffLicensedOnDate(doc, '2027-01-08')).toBe(false);
  });

  test('schedules expiring doctor in week 1 of a 1-month roster and blocks overnight crossing expiry', () => {
    const dates = [];
    for (let d = 1; d <= 31; d += 1) {
      dates.push(`2027-01-${String(d).padStart(2, '0')}`);
    }

    const rawStaff = [
      {
        employee_code: 'DOC-EXP',
        first_name: 'HetHan',
        last_name: 'BS',
        role: 'DOCTOR',
        verified_license_count: 1,
        license_expiration_date: '2027-01-07'
      },
      {
        employee_code: 'DOC-02',
        first_name: 'Valid2',
        last_name: 'BS',
        role: 'DOCTOR',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      },
      {
        employee_code: 'DOC-03',
        first_name: 'Valid3',
        last_name: 'BS',
        role: 'DOCTOR',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      },
      {
        employee_code: 'NUR-01',
        first_name: 'DD1',
        last_name: 'DD',
        role: 'NURSE',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      },
      {
        employee_code: 'NUR-02',
        first_name: 'DD2',
        last_name: 'DD',
        role: 'NURSE',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      },
      {
        employee_code: 'NUR-03',
        first_name: 'DD3',
        last_name: 'DD',
        role: 'NURSE',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      },
      {
        employee_code: 'NUR-04',
        first_name: 'DD4',
        last_name: 'DD',
        role: 'NURSE',
        verified_license_count: 1,
        license_expiration_date: '2030-12-31'
      }
    ];

    const result = optimizeClinicalRoster({
      rawStaff,
      dates,
      resolvedDeptCode: 'DEP-EMERG',
      rotationModel: '3CA_4KIP',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      includeBenchmark: false
    });

    const docExpShifts = result.shifts.filter((s) => s.staff_id === 'DOC-EXP');
    expect(docExpShifts.length).toBeGreaterThan(0);
    expect(result.excluded_unlicensed.some((e) => e.staff_id === 'DOC-EXP')).toBe(false);
    expect(
      result.decision_explanations.some(
        (e) => e.type === 'PARTIAL_WINDOW_CCHN' && e.staff_id === 'DOC-EXP'
      )
    ).toBe(true);

    // Zero shifts may start or end past 2027-01-07 (including overnight NIGHT shift on 2027-01-07)
    const illegalShifts = docExpShifts.filter(
      (s) =>
        String(s.start_time).slice(0, 10) > '2027-01-07' ||
        String(s.end_time).slice(0, 10) > '2027-01-07'
    );
    expect(illegalShifts).toHaveLength(0);
    expect(result.audit.cchn_violations).toBe(0);
    expect(result.audit.total_violations).toBe(0);
  });

  test('verifyRosterInvariants flags manually injected overnight shift crossing CCHN expiry', () => {
    const staffMap = new Map([
      [
        'DOC-EXP',
        {
          employee_code: 'DOC-EXP',
          role: 'DOCTOR',
          verified_license_count: 1,
          license_expiration_date: '2027-01-07',
          is_unlicensed_for_window: false
        }
      ]
    ]);

    const audit = verifyRosterInvariants({
      shifts: [
        {
          id: 'shift-cross-midnight',
          staff_id: 'DOC-EXP',
          start_time: '2027-01-07 21:00:00',
          end_time: '2027-01-08 07:00:00',
          shift_type: 'NIGHT'
        }
      ],
      staffMap
    });

    expect(audit.cchn_violations).toBe(1);
    expect(audit.is_valid).toBe(false);
    expect(audit.item_violations[0].violations).toContain('C1_CCHN_INVALID_OR_EXPIRED');
  });

  test('shiftService SQL uses start_date and MAX(expiration_date) in all autoRotate and validateDraft queries', async () => {
    const seenCalls = [];
    pool.query.mockImplementation(async (sql, params) => {
      if (String(sql).includes('FROM Employees e')) {
        seenCalls.push({ sql: String(sql), params });
        return [[
          {
            id: 1,
            employee_code: 'DOC-1',
            first_name: 'A',
            last_name: 'BS',
            role: 'DOCTOR',
            verified_license_count: 1,
            license_expiration_date: '2030-01-01',
            active_surge_count: 0
          },
          {
            id: 2,
            employee_code: 'DOC-2',
            first_name: 'B',
            last_name: 'BS',
            role: 'DOCTOR',
            verified_license_count: 1,
            license_expiration_date: '2030-01-01',
            active_surge_count: 0
          }
        ]];
      }
      return [[]];
    });

    // Branch 1: default department query
    await shiftService.autoRotateDepartmentTeams({
      department_code: 'DEP-EMERG',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      preview_only: true
    });

    // Branch 2: staff_ids query
    await shiftService.autoRotateDepartmentTeams({
      department_code: 'DEP-EMERG',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      staff_ids: ['DOC-1', 'DOC-2'],
      preview_only: true
    });

    // Branch 3: manual teams query
    await shiftService.autoRotateDepartmentTeams({
      department_code: 'DEP-EMERG',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      teams: { TEAM_A: ['DOC-1'], TEAM_B: ['DOC-2'] },
      preview_only: true
    });

    // Branch 4: validateDraftRoster query
    await shiftService.validateDraftRoster({
      department_code: 'DEP-EMERG',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      custom_shifts: []
    });

    expect(seenCalls).toHaveLength(4);
    for (const call of seenCalls) {
      expect(call.sql).toContain('MAX(ml2.expiration_date)');
      expect(call.sql).not.toContain('MIN(ml2.expiration_date)');
      expect(call.sql).toContain('license_expiration_date');
      expect(call.params[0]).toBe('2027-01-01');
    }
  });
});
