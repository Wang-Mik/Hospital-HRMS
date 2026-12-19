import payrollReconciliationService from '../services/payrollReconciliationService.js';

const actorFrom = (req) => ({ ...(req.user || {}), ip: req.ip });

export const payrollReconciliationController = {
  async list(req, res) {
    try { return res.json({ success: true, data: await payrollReconciliationService.listBatches() }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async mine(req, res) {
    try { return res.json({ success: true, data: await payrollReconciliationService.getMyRows(req.user.employee_code) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async get(req, res) {
    try { return res.json({ success: true, data: await payrollReconciliationService.getBatch(req.params.id) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async create(req, res) {
    try { return res.status(201).json({ success: true, data: await payrollReconciliationService.createBatch(req.body, actorFrom(req)) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async resolveRow(req, res) {
    try { return res.json({ success: true, data: await payrollReconciliationService.resolveAccountingRow(req.params.rowId, req.body, actorFrom(req)) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async employeeDecision(req, res) {
    try { return res.json({ success: true, data: await payrollReconciliationService.employeeDecision(req.params.rowId, req.body, actorFrom(req)) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  },
  async createRun(req, res) {
    try { return res.status(201).json({ success: true, data: await payrollReconciliationService.createOfficialRun(req.params.batchId, actorFrom(req)) }); }
    catch (error) { return res.status(error.statusCode || 500).json({ success: false, message: error.message }); }
  }
};

export default payrollReconciliationController;
