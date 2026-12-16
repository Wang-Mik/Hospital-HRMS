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
  evaluateDonorDeptImpact,
  classifyPriorityTier,
  compareSurgeCandidates,
  assembleRapidResponseTeam
} from '../src/services/surgeIntelligenceService.js';

const TEST_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-at-least-32-chars-long';

function makeToken(role, employee_code = 'EMP-DOC-001', department_code = 'DEP-EMERG') {
  return jwt.sign(
    { account_id: `acc-${role}`, role, employee_code, department_code },
    TEST_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Clinical Surge Command Center (5 Pillars + Breakthroughs A, B, C)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockReset();
    pool.execute.mockReset();
  });

  it('enforces all 5 Hard Clinical Gates (including Leave C3 & Active On-Shift) and computes Benchmark', async () => {
    const mockStaff = [
      { emp_id: 1, employee_code: 'EMP-DOC-OK', first_name: 'An', last_name: 'BS', role: 'DOCTOR', specialty: 'Cấp cứu', department_code: 'DEP-EMERG', department_name: 'Cấp cứu', on_call_shift_id: 's1' },
      { emp_id: 2, employee_code: 'EMP-DOC-LEAVE', first_name: 'Bình', last_name: 'BS', role: 'DOCTOR', specialty: 'Cấp cứu', department_code: 'DEP-EMERG', department_name: 'Cấp cứu', on_call_shift_id: null },
      { emp_id: 3, employee_code: 'EMP-DOC-ONSHIFT', first_name: 'Chi', last_name: 'BS', role: 'DOCTOR', specialty: 'Cấp cứu', department_code: 'DEP-EMERG', department_name: 'Cấp cứu', on_call_shift_id: null }
    ];
    const mockLicenses = [
      { employee_id: 1, license_number: 'CCHN-1', verification_status: 'VERIFIED', expiration_date: '2029-01-01' },
      { employee_id: 2, license_number: 'CCHN-2', verification_status: 'VERIFIED', expiration_date: '2029-01-01' },
      { employee_id: 3, license_number: 'CCHN-3', verification_status: 'VERIFIED', expiration_date: '2029-01-01' }
    ];

    pool.query
      .mockResolvedValueOnce([mockStaff]) // 1. Employees
      .mockResolvedValueOnce([mockLicenses]) // 2. Licenses
      .mockResolvedValueOnce([[]]) // 3. Recent night shifts
      .mockResolvedValueOnce([[]]) // 4. Active surge dispatches
      .mockResolvedValueOnce([[]]) // 5. Monthly attendances
      .mockResolvedValueOnce([[{ staff_id: 'EMP-DOC-LEAVE', leave_type: 'ANNUAL', start_date: '2026-11-27', end_date: '2026-11-28' }]]) // 6. Leave C3
      .mockResolvedValueOnce([[{ staff_id: 'EMP-DOC-ONSHIFT', department_code: 'DEP-EMERG', status: 'IN_PROGRESS', start_time: '2026-11-27 07:00:00', end_time: '2026-11-27 17:00:00' }]]) // 7. Active shift
      .mockResolvedValueOnce([[{ staff_id: 'EMP-DOC-OK', total_calls: 4, accepted_count: 4 }]]); // 8. Historical reliability

    const token = makeToken('DEPARTMENT_HEAD', 'EMP-HEAD-01', 'DEP-EMERG');
    const res = await request(app)
      .get('/api/surge-dispatches/candidates/DEP-EMERG?alert_level=LEVEL_1_SURGE')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.candidates).toHaveLength(1);
    expect(res.body.data.candidates[0].staff_id).toBe('EMP-DOC-OK');
    expect(res.body.data.excluded_candidates.some((e) => e.gate_code === 'GATE_LEAVE')).toBe(true);
    expect(res.body.data.excluded_candidates.some((e) => e.gate_code === 'GATE_ACTIVE_SHIFT')).toBe(true);
    expect(res.body.data.playbooks).toHaveLength(4);
    expect(res.body.data.benchmark.naive_phone_tree.total_unsafe_calls).toBe(2);
    expect(res.body.data.benchmark.clinical_priority_engine.leave_violations).toBe(0);
    expect(res.body.data.benchmark.clinical_priority_engine.on_shift_collisions).toBe(0);
  });

  it('Breakthrough A: flags CRITICAL_SHORTAGE when pulling sole Doctor from donor department 24h shift', () => {
    const donorDoc = { employee_code: 'EMP-SURG-01', role: 'DOCTOR', department_code: 'DEP-SURG', department_name: 'Khoa Ngoại' };
    const upcomingShifts = [
      { staff_id: 'EMP-SURG-01', department_code: 'DEP-SURG', staff_role: 'DOCTOR', start_time: '2026-11-28 07:00:00', end_time: '2026-11-28 17:00:00' }
    ];

    const impact = evaluateDonorDeptImpact(donorDoc, 'DEP-EMERG', upcomingShifts);
    expect(impact.risk_level).toBe('CRITICAL_SHORTAGE');
    expect(impact.remaining_same_role_count).toBe(0);

    // CRITICAL_SHORTAGE automatically demotes candidate to T4 Last Resort
    const tier = classifyPriorityTier(donorDoc, 'DEP-EMERG', impact, 110);
    expect(tier.priority_tier).toBe(4);
    expect(tier.tier_code).toBe('T4_LAST_RESORT');
    expect(tier.is_donor_critical).toBe(true);
  });

  it('Lexicographic Tiered Dispatch: orders T1..T4, prioritizes 30d fairness before monthly hours, and demotes >200h to T4', () => {
    const t4Overtime = classifyPriorityTier(
      { employee_code: 'D-OT', department_code: 'DEP-HSTC', on_call_shift_id: 'oc-1' },
      'DEP-HSTC',
      { risk_level: 'SAFE' },
      205
    );
    expect(t4Overtime.priority_tier).toBe(4);
    expect(t4Overtime.is_overtime_cap).toBe(true);

    const list = [
      { staff_id: 'A-T2-2SURGE', priority_tier: 2, recent_surge_count_30d: 2, month_hours: 80, experience_years: 10 },
      { staff_id: 'B-T2-0SURGE-HIGHH', priority_tier: 2, recent_surge_count_30d: 0, month_hours: 150, experience_years: 5 },
      { staff_id: 'C-T2-0SURGE-LOWH', priority_tier: 2, recent_surge_count_30d: 0, month_hours: 100, experience_years: 3 },
      { staff_id: 'D-T1', priority_tier: 1, recent_surge_count_30d: 3, month_hours: 170, experience_years: 2 },
      { staff_id: 'E-T4', priority_tier: 4, recent_surge_count_30d: 0, month_hours: 210, experience_years: 12 }
    ];
    list.sort(compareSurgeCandidates);
    expect(list.map((x) => x.staff_id)).toEqual([
      'D-T1',
      'C-T2-0SURGE-LOWH',
      'B-T2-0SURGE-HIGHH',
      'A-T2-2SURGE',
      'E-T4'
    ]);
  });

  it('Breakthrough B: assembles optimal Multi-Role Rapid Response Team with ETA & QĐ 73 estimate', () => {
    const candidates = [
      { staff_id: 'DOC-1', full_name: 'BS 1', role: 'DOCTOR', department_code: 'DEP-EMERG', is_cross_department: false, priority_tier: 1, recent_surge_count_30d: 0, month_hours: 110, eta_minutes: 15, donor_impact: { risk_level: 'SAFE' } },
      { staff_id: 'NUR-1', full_name: 'DD 1', role: 'NURSE', department_code: 'DEP-ICU', is_cross_department: true, priority_tier: 3, recent_surge_count_30d: 0, month_hours: 120, eta_minutes: 20, donor_impact: { risk_level: 'SAFE' } },
      { staff_id: 'NUR-2', full_name: 'DD 2', role: 'NURSE', department_code: 'DEP-SURG', is_cross_department: true, priority_tier: 3, recent_surge_count_30d: 1, month_hours: 130, eta_minutes: 25, donor_impact: { risk_level: 'SAFE' } }
    ];

    const team = assembleRapidResponseTeam(candidates, { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 }, 'CODE_RED');
    expect(team.is_complete).toBe(true);
    expect(team.assembled_count).toBe(3);
    expect(team.team_readiness_eta_minutes).toBe(25);
    expect(team.total_estimated_qd73_vnd).toBeGreaterThan(0);
    expect(team.donor_departments_used).toEqual(expect.arrayContaining(['DEP-ICU', 'DEP-SURG']));
  });

  it('Breakthrough C: blocks IDOR self-respond (403) and triggers Zero-Wait Auto-Failover on own REJECTED', async () => {
    const activeDispatch = {
      id: 'disp-1',
      department_code: 'DEP-EMERG',
      alert_level: 'LEVEL_1_SURGE',
      status: 'IN_PROGRESS',
      selected_staff_id: 'EMP-DOC-01',
      response_status: 'PENDING',
      candidates_snapshot: JSON.stringify([
        { staff_id: 'EMP-DOC-01', full_name: 'BS 1', role: 'DOCTOR', attempted: true, call_status: 'CALLING' },
        { staff_id: 'EMP-DOC-02', full_name: 'BS 2', role: 'DOCTOR', attempted: false, call_status: 'STANDBY', phone_contact: '0909111222', suitability_score: 88 }
      ])
    };

    // 1. Impersonator gets 403
    pool.query.mockResolvedValueOnce([[activeDispatch]]);
    const wrongToken = makeToken('DOCTOR', 'EMP-DOC-99', 'DEP-EMERG');
    const forbiddenRes = await request(app)
      .post('/api/surge-dispatches/disp-1/self-respond')
      .set('Authorization', `Bearer ${wrongToken}`)
      .send({ response: 'ACCEPTED_15M' });
    expect(forbiddenRes.status).toBe(403);

    // 2. Actual dispatched responder clicks REJECTED -> Auto-Failover to EMP-DOC-02
    pool.query
      .mockResolvedValueOnce([[activeDispatch]]) // selfRespond lookup
      .mockResolvedValueOnce([[activeDispatch]]); // logCallResult lookup
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const ownerToken = makeToken('DOCTOR', 'EMP-DOC-01', 'DEP-EMERG');
    const failoverRes = await request(app)
      .post('/api/surge-dispatches/disp-1/self-respond')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ response: 'REJECTED', note: 'Đang cấp cứu ngoài viện' });

    expect(failoverRes.status).toBe(200);
    expect(failoverRes.body.status).toBe('REJECTED_AND_FALLBACK');
    expect(failoverRes.body.data.selected_staff_id).toBe('EMP-DOC-02');
    expect(failoverRes.body.data.call_timeline.length).toBeGreaterThanOrEqual(2);
  });

  it('One-Click Escalation: Department Head sends request while Hospital Director escalates immediately', async () => {
    const activeDispatch = {
      id: 'disp-esc-1',
      department_code: 'DEP-EMERG',
      alert_level: 'LEVEL_1_SURGE',
      status: 'IN_PROGRESS',
      selected_staff_id: 'EMP-DOC-01',
      response_status: 'UNREACHABLE',
      candidates_snapshot: '[]'
    };

    // Department Head -> request_sent
    pool.query.mockResolvedValueOnce([[activeDispatch]]);
    pool.execute.mockResolvedValue([{ affectedRows: 1 }]);
    const headToken = makeToken('DEPARTMENT_HEAD', 'EMP-HEAD-01', 'DEP-EMERG');
    const headRes = await request(app)
      .post('/api/surge-dispatches/disp-esc-1/escalate')
      .set('Authorization', `Bearer ${headToken}`)
      .send({ target_alert_level: 'LEVEL_2_DISASTER' });
    expect(headRes.status).toBe(200);
    expect(headRes.body.escalated).toBe(false);
    expect(headRes.body.request_sent).toBe(true);

    // Analytics endpoint
    pool.query.mockResolvedValueOnce([[
      {
        id: 'disp-1',
        department_code: 'DEP-EMERG',
        alert_level: 'CODE_RED',
        selected_staff_id: 'EMP-DOC-01',
        response_status: 'ACCEPTED',
        status: 'RESOLVED',
        estimated_arrival_minutes: 15,
        created_at: '2026-11-27T10:00:00Z',
        acknowledged_at: '2026-11-27T10:08:00Z',
        actual_clock_in_time: '2026-11-27T10:12:00Z'
      }
    ]]);
    const dirToken = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-01', 'DEP-BGD');
    const analyticsRes = await request(app)
      .get('/api/surge-dispatches/analytics')
      .set('Authorization', `Bearer ${dirToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.sla_compliance_pct).toBe(100);
    expect(analyticsRes.body.data.cross_dept_escalations).toBe(1);
    expect(analyticsRes.body.data.total_estimated_qd73_vnd).toBe(450000);
  });

  it('Level-2 Escalation & Multi-Responder Dispatch adds #2, #3 to CALLING and allows per-responder selfRespond & logCall', async () => {
    const mockSnapL1 = [
      { staff_id: 'EMP-DOC-01', full_name: 'BS 1', role: 'DOCTOR', phone_contact: '0901', department_code: 'DEP-EMERG', attempted: true, call_status: 'CALLING', priority_tier: 1 }
    ];
    const activeL1 = {
      id: 'disp-l2-esc',
      department_code: 'DEP-EMERG',
      alert_level: 'LEVEL_1_SURGE',
      status: 'IN_PROGRESS',
      selected_staff_id: 'EMP-DOC-01',
      response_status: 'PENDING',
      candidates_snapshot: JSON.stringify(mockSnapL1)
    };

    // Mock pool.query for escalateDispatch (lookup row) + 9 queries inside getCandidatesForSurge
    pool.query
      .mockResolvedValueOnce([[activeL1]]) // SELECT * FROM Surge_Dispatches
      .mockResolvedValueOnce([[ // 1. Employees
        { emp_id: 1, employee_code: 'EMP-DOC-01', first_name: '1', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-EMERG', department_name: 'Cấp Cứu', phone: '0901' },
        { emp_id: 2, employee_code: 'EMP-DOC-02', first_name: '2', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-NOI', department_name: 'Nội', phone: '0902' },
        { emp_id: 3, employee_code: 'EMP-NUR-01', first_name: '3', last_name: 'ĐD', role: 'NURSE', department_code: 'DEP-NGOAI', department_name: 'Ngoại', phone: '0903' }
      ]])
      .mockResolvedValueOnce([[ // 2. Medical_Licenses
        { employee_id: 1, license_number: 'CCHN-1', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' },
        { employee_id: 2, license_number: 'CCHN-2', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' },
        { employee_id: 3, license_number: 'CCHN-3', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' }
      ]])
      .mockResolvedValueOnce([[]]) // 3. night shifts 24h
      .mockResolvedValueOnce([[]]) // 4. active dispatches
      .mockResolvedValueOnce([[]]) // 5. attendances
      .mockResolvedValueOnce([[]]) // 6. leaves
      .mockResolvedValueOnce([[]]) // 7. active/upcoming shifts 24h
      .mockResolvedValueOnce([[]]) // 8. recent surge 30d
      .mockResolvedValueOnce([[]]); // 9. academic degrees
    pool.execute.mockResolvedValue([{ affectedRows: 1 }]);

    const dirToken = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-01', 'DEP-BGD');
    const escRes = await request(app)
      .post('/api/surge-dispatches/disp-l2-esc/escalate')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({
        target_alert_level: 'LEVEL_2_DISASTER',
        additional_staff_ids: ['EMP-DOC-02', 'EMP-NUR-01']
      });

    expect(escRes.status).toBe(200);
    expect(escRes.body.escalated).toBe(true);
    const activeIds = (escRes.body.data.active_responders || []).map((r) => r.staff_id);
    expect(activeIds).toEqual(expect.arrayContaining(['EMP-DOC-01', 'EMP-DOC-02', 'EMP-NUR-01']));

    // Responder #2 (EMP-DOC-02) can selfRespond ACCEPTED_15M directly (not blocked by 403!)
    const updatedRowAfterEsc = {
      ...activeL1,
      alert_level: 'LEVEL_2_DISASTER',
      candidates_snapshot: JSON.stringify(escRes.body.data.candidates_snapshot)
    };
    pool.query.mockResolvedValueOnce([[updatedRowAfterEsc]]);
    pool.query.mockResolvedValueOnce([[updatedRowAfterEsc]]);
    pool.query.mockResolvedValueOnce([[]]); // _syncEmergencyShiftForResponder check

    const doc2Token = makeToken('DOCTOR', 'EMP-DOC-02', 'DEP-NOI');
    const selfRes = await request(app)
      .post('/api/surge-dispatches/disp-l2-esc/self-respond')
      .set('Authorization', `Bearer ${doc2Token}`)
      .send({ response: 'ACCEPTED_15M' });

    expect(selfRes.status).toBe(200);
    const doc2State = selfRes.body.data.candidates_snapshot.find((c) => c.staff_id === 'EMP-DOC-02');
    expect(doc2State?.call_status).toBe('ACCEPTED');
  });

  it('Active CODE_RED (Level 3) session allows adding multiple responders at once & locks active multi-responders from other dispatches', async () => {
    const activeCodeRed = {
      id: 'disp-red-multi',
      department_code: 'DEP-EMERG',
      alert_level: 'CODE_RED',
      status: 'IN_PROGRESS',
      selected_staff_id: 'EMP-DOC-01',
      response_status: 'ACCEPTED',
      candidates_snapshot: JSON.stringify([
        { staff_id: 'EMP-DOC-01', full_name: 'BS 1', role: 'DOCTOR', phone_contact: '0901', department_code: 'DEP-EMERG', attempted: true, call_status: 'ACCEPTED', priority_tier: 1 }
      ])
    };

    pool.query
      .mockResolvedValueOnce([[activeCodeRed]])
      .mockResolvedValueOnce([[ // Employees
        { emp_id: 1, employee_code: 'EMP-DOC-01', first_name: '1', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-EMERG', department_name: 'Cấp Cứu', phone: '0901' },
        { emp_id: 2, employee_code: 'EMP-DOC-02', first_name: '2', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-NOI', department_name: 'Nội', phone: '0902' },
        { emp_id: 3, employee_code: 'EMP-NUR-02', first_name: '2', last_name: 'ĐD', role: 'NURSE', department_code: 'DEP-NGOAI', department_name: 'Ngoại', phone: '0904' }
      ]])
      .mockResolvedValueOnce([[ // Medical_Licenses
        { employee_id: 1, license_number: 'CCHN-1', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' },
        { employee_id: 2, license_number: 'CCHN-2', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' },
        { employee_id: 3, license_number: 'CCHN-3', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' }
      ]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);
    pool.execute.mockResolvedValue([{ affectedRows: 1 }]);

    const dirToken = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-01', 'DEP-BGD');
    const addRes = await request(app)
      .post('/api/surge-dispatches/disp-red-multi/escalate')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({
        target_alert_level: 'CODE_RED',
        additional_staff_ids: ['EMP-DOC-02', 'EMP-NUR-02']
      });

    expect(addRes.status).toBe(200);
    expect(addRes.body.data.alert_level).toBe('CODE_RED');
    const activeIds = addRes.body.data.active_responders.map((r) => r.staff_id);
    expect(activeIds).toEqual(expect.arrayContaining(['EMP-DOC-01', 'EMP-DOC-02', 'EMP-NUR-02']));

    // Verify getCandidatesForSurge for another dept locks EMP-DOC-02 & EMP-NUR-02 (GATE_BUSY_SURGE)
    pool.query
      .mockResolvedValueOnce([[ // Employees
        { emp_id: 2, employee_code: 'EMP-DOC-02', first_name: '2', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-NOI', department_name: 'Nội', phone: '0902' },
        { emp_id: 3, employee_code: 'EMP-NUR-02', first_name: '2', last_name: 'ĐD', role: 'NURSE', department_code: 'DEP-NGOAI', department_name: 'Ngoại', phone: '0904' }
      ]])
      .mockResolvedValueOnce([[
        { employee_id: 2, license_number: 'CCHN-2', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' },
        { employee_id: 3, license_number: 'CCHN-3', verification_status: 'VERIFIED', issue_date: '2020-01-01', expiration_date: '2030-01-01' }
      ]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{
        selected_staff_id: 'EMP-DOC-01',
        candidates_snapshot: JSON.stringify(addRes.body.data.candidates_snapshot)
      }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);

    const candRes = await request(app)
      .get('/api/surge-dispatches/candidates/DEP-NOI?alert_level=LEVEL_2_DISASTER')
      .set('Authorization', `Bearer ${dirToken}`);

    expect(candRes.status).toBe(200);
    expect(candRes.body.data.candidates).toHaveLength(0);
    expect(candRes.body.data.excluded_candidates.filter((e) => e.gate_code === 'GATE_BUSY_SURGE')).toHaveLength(2);
  });
});
