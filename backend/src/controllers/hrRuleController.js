import hrRuleService from '../services/hrRuleService.js';

const actorFrom = (req) => ({ ...(req.user || {}), ip: req.ip });

export const hrRuleController = {
  async list(req, res) {
    try {
      const data = await hrRuleService.list(String(req.params.domain || '').toUpperCase());
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },
  async createDraft(req, res) {
    try {
      const data = await hrRuleService.createDraft({ ...req.body, domain: String(req.params.domain || '').toUpperCase() }, actorFrom(req));
      return res.status(201).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },
  async submit(req, res) {
    try {
      const data = await hrRuleService.submit(req.params.id, actorFrom(req));
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },
  async approve(req, res) {
    try {
      const data = await hrRuleService.approve(req.params.id, actorFrom(req));
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },
  async effective(req, res) {
    try {
      const date = req.query.date || new Date().toISOString().slice(0, 10);
      const data = await hrRuleService.getEffective(String(req.params.domain || '').toUpperCase(), date);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  }
};

export default hrRuleController;
