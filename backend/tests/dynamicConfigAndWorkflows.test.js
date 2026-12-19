import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';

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
import app from '../src/app.js';
import {
  DEFAULT_HOSPITAL_POLICY,
  resolveEmployeeCompensationPolicy,
  resolveKpiConfig
} from '../src/services/configService.js';
import { inferAuditModuleCode } from '../src/services/auditService.js';

function signToken(user) {
  const secret = process.env.JWT_SECRET || 'fallback_hospital_secret_key_for_dev_only';
  return jwt.sign(user, secret, { expiresIn: '1h' });
}

describe('Dynamic Config Hierarchy, Audit Inference, Devices & Reports', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('4-Tier Employee Compensation Policy Resolution', () => {
    it('resolves Global Policy -> Dept/Role Scope -> Seniority Tier -> Individual Override', () => {
      const result = resolveEmployeeCompensationPolicy({
        emp: {
          employee_code: 'EMP-DOC-001',
          department_code: 'DEP-CC',
          role: 'DOCTOR',
          hire_date: '2018-01-01'
        },
        payRate: {
          base_hourly_rate: 150000,
          personal_allowance: 2500000,
          personal_kpi_bonus_override: 4500000,
          night_multiplier_override: 0.45,
          overtime_multiplier_override: 1.75,
          seniority_exempt: false
        },
        policy: { ...DEFAULT_HOSPITAL_POLICY, default_base_hourly_rate: 100000 },
        scopeOverrides: [
          {
            department_code: 'DEP-CC',
            role_code: 'DOCTOR',
            base_hourly_rate: 130000,
            hazard_allowance: 1200000,
            kpi_bonus_multiplier: 1.2,
            is_active: true
          }
        ],
        seniorityTiers: [
          {
            tier_name: '5-10 năm',
            min_years: 5,
            max_years: 10,
            hourly_rate_multiplier: 1.1,
            monthly_seniority_allowance: 1000000,
            is_active: true
          }
        ],
        referenceDate: new Date('2026-06-01')
      });

      expect(result.effective_hourly_rate).toBe(165000); // 150000 * 1.1
      expect(result.night_shift_multiplier).toBe(0.45);
      expect(result.overtime_multiplier).toBe(1.75);
      expect(result.hazard_allowance).toBe(1200000);
      expect(result.seniority_allowance).toBe(1000000);
      expect(result.personal_allowance).toBe(2500000);
      expect(result.personal_kpi_bonus_override).toBe(4500000);
    });

    it('derives hourly rate from fixed_monthly_salary when base_hourly_rate is 0 and respects seniority_exempt', () => {
      const result = resolveEmployeeCompensationPolicy({
        emp: {
          employee_code: 'EMP-STF-009',
          department_code: 'DEP-TC',
          role: 'STAFF',
          hire_date: '2015-01-01'
        },
        payRate: {
          base_hourly_rate: 0,
          fixed_monthly_salary: 17600000,
          seniority_exempt: true
        },
        policy: { ...DEFAULT_HOSPITAL_POLICY, standard_monthly_hours: 176 },
        scopeOverrides: [],
        seniorityTiers: [
          {
            tier_name: 'Trên 10 năm',
            min_years: 10,
            max_years: null,
            hourly_rate_multiplier: 1.25,
            monthly_seniority_allowance: 2000000,
            is_active: true
          }
        ],
        referenceDate: new Date('2026-06-01')
      });

      expect(result.effective_hourly_rate).toBe(100000); // 17,600,000 / 176, exempt from 1.25x
      expect(result.seniority_allowance).toBe(0);
    });
  });

  describe('Dynamic KPI % Resolution', () => {
    it('prefers Department + Role specific config before falling back to ALL', () => {
      const resolved = resolveKpiConfig({
        departmentCode: 'DEP-CC',
        role: 'DOCTOR',
        kpiConfigs: [
          {
            department_code: 'ALL',
            role_code: 'ALL',
            weight_discipline: 20,
            weight_task_completion: 20,
            weight_work_quality: 20,
            weight_communication: 20,
            weight_competence: 10,
            weight_innovation: 10,
            target_shifts: 20,
            target_hours: 160,
            is_active: true
          },
          {
            department_code: 'DEP-CC',
            role_code: 'DOCTOR',
            weight_discipline: 10,
            weight_task_completion: 20,
            weight_work_quality: 40,
            weight_communication: 10,
            weight_competence: 15,
            weight_innovation: 5,
            target_shifts: 24,
            target_hours: 192,
            bonus_a_vnd: 3500000,
            is_active: true
          }
        ]
      });

      expect(resolved.weights.work_quality).toBe(0.4);
      expect(resolved.target_shifts).toBe(24);
      expect(resolved.bonus_a_vnd).toBe(3500000);
    });
  });

  describe('Audit Module Inference', () => {
    it('maps resource types and explicit module codes accurately to module codes', () => {
      expect(inferAuditModuleCode('Pay_Rates')).toBe('PAYROLL');
      expect(inferAuditModuleCode('Attendance_Adjustments')).toBe('ATTENDANCE');
      expect(inferAuditModuleCode('Hospital_Policy_Configs')).toBe('CONFIG');
      expect(inferAuditModuleCode('Monthly_KPIs')).toBe('KPI');
    });
  });

  describe('API Validation & Role Security Boundaries', () => {
    const hrToken = signToken({
      employee_code: 'EMP-HR-001',
      role: 'HR_MANAGER',
      name: 'HR Manager'
    });
    const staffToken = signToken({
      employee_code: 'EMP-DOC-001',
      role: 'DOCTOR',
      name: 'Doctor One'
    });

    it('rejects PUT /api/config/kpi when 6 criteria weights do not sum to 100%', async () => {
      const res = await request(app)
        .put('/api/config/kpi')
        .set('Authorization', `Bearer ${hrToken}`)
        .send({
          department_code: 'DEP-CC',
          role_code: 'DOCTOR',
          weight_discipline: 30,
          weight_task_completion: 30,
          weight_work_quality: 30,
          weight_communication: 5,
          weight_competence: 5,
          weight_innovation: 10
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('denies STAFF from accessing GET /api/hr/audit-logs and allows HR_MANAGER', async () => {
      const forbiddenRes = await request(app)
        .get('/api/hr/audit-logs')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(forbiddenRes.status).toBe(403);

      pool.query
        .mockResolvedValueOnce([[{ total: 1 }]])
        .mockResolvedValueOnce([[
          {
            id: 'log-1',
            actor_id: 'EMP-HR-001',
            action: 'UPDATE_PAY_RATE',
            module_code: 'PAYROLL',
            resource_type: 'Pay_Rates',
            old_values: '{"base_hourly_rate":100000}',
            new_values: '{"base_hourly_rate":120000}',
            created_at: new Date().toISOString()
          }
        ]]);

      const okRes = await request(app)
        .get('/api/hr/audit-logs?module_code=PAYROLL')
        .set('Authorization', `Bearer ${hrToken}`);

      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);
      expect(okRes.body.data).toHaveLength(1);
    });

    it('allows authenticated retrieval of simulated attendance devices report for HR_MANAGER', async () => {
      pool.query.mockResolvedValueOnce([[
        {
          id: 'dev-1',
          device_code: 'MCC-ICU-01',
          device_name: 'Máy chấm công ICU',
          location_name: 'Tầng 2 - Cửa khoa ICU',
          total_punches: 42,
          late_punches: 3
        }
      ]]);

      const res = await request(app)
        .get('/api/reports/attendance-devices')
        .set('Authorization', `Bearer ${hrToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.rows).toHaveLength(1);
      expect(res.body.data.rows[0].location_name).toContain('ICU');
    });
  });
});
