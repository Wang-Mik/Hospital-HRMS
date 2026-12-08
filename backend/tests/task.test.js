import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';

// Mock database pool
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
import { withTransaction, mapDbConcurrencyError } from '../src/utils/dbTx.js';

describe('Backend Task Management Routes & Controller Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/tasks', () => {
    it('should create a daily task and return 201', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .post('/api/tasks')
        .send({
          title: 'Daily ICU Rounds',
          description: 'Check ICU bed status and triage summaries',
          assigned_to: 'EMP-DOC-002',
          assigned_by: 'EMP-DOC-001',
          status: 'PENDING',
          due_date: '2026-08-20 12:00:00'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Daily ICU Rounds');
      expect(res.body.data.assigned_to).toBe('EMP-DOC-002');
      expect(res.body.data.status).toBe('PENDING');
    });

    it('should return 400 if title or assigned_to is missing', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({
          description: 'Missing title and assignee'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for invalid status', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({
          title: 'Invalid Task',
          assigned_to: 'EMP-DOC-001',
          status: 'INVALID_STATUS'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/tasks', () => {
    it('should return list of daily tasks with 200', async () => {
      const mockTasks = [
        {
          id: 'task-1',
          title: 'Ventilator Inspection',
          assigned_to: 'EMP-DOC-002',
          status: 'PENDING'
        }
      ];

      pool.query.mockResolvedValueOnce([mockTasks]);

      const res = await request(app).get('/api/tasks?assigned_to=EMP-DOC-002');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(1);
      expect(res.body.data[0].title).toBe('Ventilator Inspection');
    });
  });

  describe('GET /api/tasks/:id', () => {
    it('should return single task with 200', async () => {
      const mockTask = {
        id: 'task-1',
        title: 'Ventilator Inspection',
        assigned_to: 'EMP-DOC-002',
        status: 'PENDING'
      };

      pool.query.mockResolvedValueOnce([[mockTask]]);

      const res = await request(app).get('/api/tasks/task-1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('task-1');
    });

    it('should return 404 if task is not found', async () => {
      pool.query.mockResolvedValueOnce([[]]);

      const res = await request(app).get('/api/tasks/non-existent');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('PATCH /api/tasks/:id', () => {
    it('should update task and return 200', async () => {
      const existingTask = {
        id: 'task-1',
        title: 'Ventilator Inspection',
        status: 'PENDING'
      };
      const updatedTask = {
        ...existingTask,
        status: 'COMPLETED'
      };

      pool.query
        .mockResolvedValueOnce([[existingTask]])
        .mockResolvedValueOnce([[updatedTask]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .patch('/api/tasks/task-1')
        .send({ status: 'COMPLETED' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('COMPLETED');
    });
  });

  describe('DELETE /api/tasks/:id', () => {
    it('should delete task and return 200', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app).delete('/api/tasks/task-1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return 404 if task not found on delete', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 0 }]);

      const res = await request(app).delete('/api/tasks/non-existent');

      expect(res.status).toBe(404);
    });
  });

  describe('Extended Task Filters, Full Field Updates & dbTx Transaction Helpers', () => {
    it('supports all task filter params, updates all editable fields, and handles 404/500 paths', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 't-1', title: 'Rounds', status: 'IN_PROGRESS' }]]);
      const filtered = await request(app).get(
        '/api/tasks?assigned_to=EMP-DOC-002&assigned_by=EMP-ADM-001&shift_id=sh-1&status=IN_PROGRESS&date=2026-10-02'
      );
      expect(filtered.status).toBe(200);
      expect(filtered.body.count).toBe(1);

      pool.query.mockResolvedValueOnce([[]]);
      const notFound = await request(app).patch('/api/tasks/missing').send({ title: 'X' });
      expect(notFound.status).toBe(404);

      const cur = { id: 't-1', title: 'Old', status: 'PENDING' };
      const upd = { ...cur, title: 'Updated Rounds', status: 'IN_PROGRESS' };
      pool.query.mockResolvedValueOnce([[cur]]).mockResolvedValueOnce([[upd]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const fullUpd = await request(app).patch('/api/tasks/t-1').send({
        title: 'Updated Rounds',
        description: 'New description',
        assigned_to: 'EMP-NUR-001',
        assigned_by: 'EMP-DOC-001',
        shift_id: 'sh-2',
        due_date: '2026-10-03T08:30:00',
        status: 'IN_PROGRESS'
      });
      expect(fullUpd.status).toBe(200);
      expect(fullUpd.body.data.title).toBe('Updated Rounds');

      pool.query.mockRejectedValueOnce(new Error('Task query failure'));
      const err = await request(app).get('/api/tasks');
      expect(err.status).toBe(500);
    });

    it('covers withTransaction commit, rollback, fallback pool mode & mapDbConcurrencyError', async () => {
      const mockConn = {
        beginTransaction: jest.fn().mockResolvedValue(),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      const fakePool = { getConnection: jest.fn().mockResolvedValue(mockConn) };

      const okRes = await withTransaction(fakePool, async (_conn, meta) => {
        expect(meta.isDedicated).toBe(true);
        return 'committed';
      });
      expect(okRes).toBe('committed');
      expect(mockConn.commit).toHaveBeenCalledTimes(1);
      expect(mockConn.release).toHaveBeenCalledTimes(1);

      mockConn.rollback.mockRejectedValueOnce(new Error('Rollback ignored'));
      await expect(
        withTransaction(fakePool, async () => {
          throw new Error('Boom');
        })
      ).rejects.toThrow('Boom');
      expect(mockConn.rollback).toHaveBeenCalledTimes(1);
      expect(mockConn.release).toHaveBeenCalledTimes(2);

      const fallbackRes = await withTransaction({}, async (_p, meta) => {
        expect(meta.isDedicated).toBe(false);
        return 42;
      });
      expect(fallbackRes).toBe(42);

      const dupErr = mapDbConcurrencyError({ errno: 1062, code: 'ER_DUP_ENTRY' });
      expect(dupErr.statusCode).toBe(409);
      expect(dupErr.code).toBe('CONCURRENT_RESOURCE_LOCKED');

      const lockErr = mapDbConcurrencyError({ errno: 1213, code: 'ER_LOCK_DEADLOCK' });
      expect(lockErr.statusCode).toBe(409);
      expect(lockErr.code).toBe('LOCK_CONTENTION');

      const passthrough = new Error('Other error');
      expect(mapDbConcurrencyError(passthrough)).toBe(passthrough);
      expect(mapDbConcurrencyError(null)).toBeNull();
    });
  });
});
