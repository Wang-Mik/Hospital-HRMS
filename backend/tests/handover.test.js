import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';

// Mock database pool
jest.mock('../src/db.js', () => {
  const mockConn = {
    beginTransaction: jest.fn().mockResolvedValue(),
    execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
    commit: jest.fn().mockResolvedValue(),
    rollback: jest.fn().mockResolvedValue(),
    release: jest.fn()
  };

  return {
    __esModule: true,
    default: {
      query: jest.fn(),
      execute: jest.fn(),
      getConnection: jest.fn().mockResolvedValue(mockConn)
    },
    testConnection: jest.fn().mockResolvedValue(true)
  };
});

import pool from '../src/db.js';
import app from '../src/app.js';

describe('Backend Shift Handover Routes & Controller Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/handovers', () => {
    it('should create a shift handover with checklists and return 201', async () => {
      const res = await request(app)
        .post('/api/handovers')
        .send({
          outgoing_shift_id: 'shift-1',
          incoming_shift_id: 'shift-2',
          critical_notes: 'All ICU patients stable. Bed 4 CT scan pending.',
          status: 'DRAFT',
          logged_by: 'EMP-DOC-001',
          checklists: [
            { item_description: 'Controlled substances verified', is_verified: true }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.outgoing_shift_id).toBe('shift-1');
      expect(res.body.data.checklists).toHaveLength(1);
    });

    it('should return 400 if outgoing_shift_id or logged_by is missing', async () => {
      const res = await request(app)
        .post('/api/handovers')
        .send({
          critical_notes: 'Missing required fields'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for invalid status', async () => {
      const res = await request(app)
        .post('/api/handovers')
        .send({
          outgoing_shift_id: 'shift-1',
          logged_by: 'EMP-DOC-001',
          status: 'INVALID_STATUS'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/handovers', () => {
    it('should return list of handovers with 200', async () => {
      const mockHandovers = [
        {
          id: 'handover-1',
          outgoing_shift_id: 'shift-1',
          status: 'DRAFT',
          logged_by: 'EMP-DOC-001'
        }
      ];

      pool.query.mockResolvedValueOnce([mockHandovers]);

      const res = await request(app).get('/api/handovers?logged_by=EMP-DOC-001');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(1);
    });
  });

  describe('GET /api/handovers/:id', () => {
    it('should return single handover with checklists', async () => {
      const mockHandover = {
        id: 'handover-1',
        outgoing_shift_id: 'shift-1',
        status: 'DRAFT',
        logged_by: 'EMP-DOC-001'
      };
      const mockChecklists = [
        { id: 'chk-1', handover_id: 'handover-1', item_description: 'Equipment check', is_verified: true }
      ];

      pool.query
        .mockResolvedValueOnce([[mockHandover]])
        .mockResolvedValueOnce([mockChecklists]);

      const res = await request(app).get('/api/handovers/handover-1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('handover-1');
      expect(res.body.data.checklists).toHaveLength(1);
    });

    it('should return 404 if handover not found', async () => {
      pool.query.mockResolvedValueOnce([[]]);

      const res = await request(app).get('/api/handovers/non-existent');

      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/handovers/:id/sign', () => {
    it('should sign and complete handover and return 200', async () => {
      const existing = { id: 'handover-1', status: 'DRAFT' };
      const completed = { id: 'handover-1', status: 'COMPLETED', acknowledged_by: 'EMP-NUR-001' };

      pool.query
        .mockResolvedValueOnce([[existing]])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([[completed]])
        .mockResolvedValueOnce([]);

      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .post('/api/handovers/handover-1/sign')
        .send({ acknowledged_by: 'EMP-NUR-001' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('COMPLETED');
    });

    it('should return 400 if acknowledged_by is missing', async () => {
      const res = await request(app)
        .post('/api/handovers/handover-1/sign')
        .send({});

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/handovers/:id/checklists', () => {
    it('should add checklist item and return 201', async () => {
      const existing = { id: 'handover-1' };
      const newChecklistItem = {
        id: 'chk-2',
        handover_id: 'handover-1',
        item_description: 'Oxygen supply checked',
        is_verified: true
      };

      pool.query
        .mockResolvedValueOnce([[existing]])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([[newChecklistItem]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .post('/api/handovers/handover-1/checklists')
        .send({ item_description: 'Oxygen supply checked', is_verified: true });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.item_description).toBe('Oxygen supply checked');
    });
  });

  describe('DELETE /api/handovers/:id', () => {
    it('should delete handover and return 200', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'handover-1', status: 'DRAFT' }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app).delete('/api/handovers/handover-1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject deleting a COMPLETED handover with 409', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'handover-1', status: 'COMPLETED' }]]);

      const res = await request(app).delete('/api/handovers/handover-1');

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Wave 1 Clinical Handover Integrity Guards', () => {
    it('should block self-signing a handover (logged_by === acknowledged_by) with 400', async () => {
      pool.query
        .mockResolvedValueOnce([[{ id: 'handover-1', status: 'PENDING_SIGNATURE', logged_by: 'EMP-DOC-001' }]])
        .mockResolvedValueOnce([[]]);

      const res = await request(app)
        .post('/api/handovers/handover-1/sign')
        .send({ acknowledged_by: 'EMP-DOC-001' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject updating a COMPLETED handover with 409', async () => {
      pool.query
        .mockResolvedValueOnce([[{ id: 'handover-1', status: 'COMPLETED', logged_by: 'EMP-DOC-001' }]])
        .mockResolvedValueOnce([[]]);

      const res = await request(app)
        .patch('/api/handovers/handover-1')
        .send({ critical_notes: 'Tampered after signing' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Extended Handover Filters, Draft Updates, Stale Guards & Checklists CRUD', () => {
    it('supports full filter query params on GET /api/handovers and handles 500 catch', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'h-flt', department_code: 'DEP-HSTC', doc_type: 'DIGITAL_LINK' }]]);
      const ok = await request(app).get(
        '/api/handovers?outgoing_shift_id=s1&incoming_shift_id=s2&department_code=DEP-HSTC&handover_category=SHIFT_HANDOVER&doc_type=DIGITAL_LINK&logged_by=EMP-DOC-001&acknowledged_by=EMP-DOC-002&status=PENDING_SIGNATURE&date=2026-10-01'
      );
      expect(ok.status).toBe(200);
      expect(ok.body.count).toBe(1);

      pool.query.mockRejectedValueOnce(new Error('Query failure'));
      const err = await request(app).get('/api/handovers');
      expect(err.status).toBe(500);
    });

    it('updates editable DRAFT handover fields, rejects stale handover updates (409), and returns 404 on unknown ID', async () => {
      pool.query.mockResolvedValueOnce([[]]);
      const notFound = await request(app).patch('/api/handovers/missing-id').send({ critical_notes: 'x' });
      expect(notFound.status).toBe(404);

      pool.query
        .mockResolvedValueOnce([[{ id: 'h-stale', status: 'PENDING_SIGNATURE', is_stale: 1, stale_reason: 'Leave approved' }]])
        .mockResolvedValueOnce([[]]);
      const stale = await request(app).patch('/api/handovers/h-stale').send({ critical_notes: 'Edit stale' });
      expect(stale.status).toBe(409);

      const draftRow = { id: 'h-draft', status: 'DRAFT', logged_by: 'EMP-DOC-001', is_stale: 0 };
      const updatedRow = { ...draftRow, status: 'PENDING_SIGNATURE', critical_notes: 'All stable' };
      pool.query
        .mockResolvedValueOnce([[draftRow]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[updatedRow]])
        .mockResolvedValueOnce([[]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const ok = await request(app)
        .patch('/api/handovers/h-draft')
        .send({
          outgoing_shift_id: 's1',
          incoming_shift_id: 's2',
          department_code: 'DEP-HSTC',
          handover_category: 'SHIFT_HANDOVER',
          doc_type: 'PHYSICAL_BOOK',
          file_url: 'https://files.local/h1.pdf',
          external_link: 'https://his.local/log/1',
          physical_book_name: 'Sổ trực ICU Q4',
          physical_book_page: '18',
          physical_storage_location: 'Tủ trực tầng 2',
          summary_metrics: { total_patients: 14, critical: 2 },
          critical_notes: 'All stable',
          status: 'PENDING_SIGNATURE',
          logged_by: 'EMP-DOC-001',
          acknowledged_by: 'EMP-DOC-002'
        });
      expect(ok.status).toBe(200);
      expect(ok.body.data.status).toBe('PENDING_SIGNATURE');
    });

    it('rejects signing already COMPLETED or STALE handovers (409) and handles 404', async () => {
      pool.query.mockResolvedValueOnce([[]]);
      const nf = await request(app).post('/api/handovers/missing/sign').send({ acknowledged_by: 'EMP-DOC-002' });
      expect(nf.status).toBe(404);

      pool.query
        .mockResolvedValueOnce([[{ id: 'h-done', status: 'COMPLETED', logged_by: 'EMP-DOC-001' }]])
        .mockResolvedValueOnce([[]]);
      const doneRes = await request(app).post('/api/handovers/h-done/sign').send({ acknowledged_by: 'EMP-DOC-002' });
      expect(doneRes.status).toBe(409);

      pool.query
        .mockResolvedValueOnce([[{ id: 'h-st', status: 'PENDING_SIGNATURE', is_stale: 1, logged_by: 'EMP-DOC-001' }]])
        .mockResolvedValueOnce([[]]);
      const stRes = await request(app).post('/api/handovers/h-st/sign').send({ acknowledged_by: 'EMP-DOC-002' });
      expect(stRes.status).toBe(409);
    });

    it('updates and deletes checklist items cleanly (200 & 404)', async () => {
      pool.query
        .mockResolvedValueOnce([[{ id: 'chk-1', item_description: 'Old', is_verified: 0 }]])
        .mockResolvedValueOnce([[{ id: 'chk-1', item_description: 'Updated item', is_verified: 1 }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const upd = await request(app)
        .patch('/api/handovers/checklists/chk-1')
        .send({ item_description: 'Updated item', is_verified: true });
      expect(upd.status).toBe(200);
      expect(upd.body.data.is_verified).toBe(true);

      pool.query.mockResolvedValueOnce([[]]);
      const updMissing = await request(app)
        .patch('/api/handovers/checklists/chk-missing')
        .send({ is_verified: true });
      expect(updMissing.status).toBe(404);

      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const delOk = await request(app).delete('/api/handovers/checklists/chk-1');
      expect(delOk.status).toBe(200);

      pool.execute.mockResolvedValueOnce([{ affectedRows: 0 }]);
      const delMissing = await request(app).delete('/api/handovers/checklists/chk-missing');
      expect(delMissing.status).toBe(404);
    });
  });
});
