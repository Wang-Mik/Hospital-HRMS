import configService from '../services/configService.js';

function extractActor(req) {
  return {
    employee_code: req.user?.employee_code || req.user?.username || 'SYSTEM',
    name: req.user?.name || req.user?.username || 'Quản trị viên',
    username: req.user?.username,
    ip: req.ip || req.connection?.remoteAddress || null
  };
}

export const configController = {
  async getAllConfigs(req, res) {
    try {
      const [policy, scope_overrides, seniority_tiers, kpi_configs, surge_playbooks] = await Promise.all([
        configService.getHospitalPolicy(),
        configService.getPayrollScopeOverrides(),
        configService.getSeniorityTiers(),
        configService.getKpiConfigs(),
        configService.getSurgePlaybooks()
      ]);
      return res.status(200).json({
        success: true,
        data: { policy, scope_overrides, seniority_tiers, kpi_configs, surge_playbooks }
      });
    } catch (error) {
      console.error('[configController.getAllConfigs Error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Không thể tải cấu hình hệ thống' });
    }
  },

  async getHospitalPolicy(req, res) {
    try {
      const data = await configService.getHospitalPolicy();
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async updateHospitalPolicy(req, res) {
    try {
      const data = await configService.updateHospitalPolicy(req.body, extractActor(req));
      return res.status(200).json({
        success: true,
        message: 'Đã cập nhật cấu hình chính sách toàn viện và ghi nhận Audit Log.',
        data
      });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getPayrollScopes(req, res) {
    try {
      const data = await configService.getPayrollScopeOverrides();
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async upsertPayrollScope(req, res) {
    try {
      const data = await configService.upsertPayrollScopeOverride(req.body, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã lưu cấu hình lương theo Khoa / Chức vụ.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async deletePayrollScope(req, res) {
    try {
      const data = await configService.deletePayrollScopeOverride(req.params.id, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã xóa cấu hình phạm vi lương.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getSeniorityTiers(req, res) {
    try {
      const data = await configService.getSeniorityTiers();
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async upsertSeniorityTier(req, res) {
    try {
      const payload = req.params.id ? { ...req.body, id: req.params.id } : req.body;
      const data = await configService.upsertSeniorityTier(payload, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã lưu cấu hình bậc thâm niên.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async deleteSeniorityTier(req, res) {
    try {
      const data = await configService.deleteSeniorityTier(req.params.id, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã xóa bậc thâm niên.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getKpiConfigs(req, res) {
    try {
      const data = await configService.getKpiConfigs();
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async upsertKpiConfig(req, res) {
    try {
      const data = await configService.upsertKpiConfig(req.body, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã lưu cấu hình % trọng số KPI.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async deleteKpiConfig(req, res) {
    try {
      const data = await configService.deleteKpiConfig(req.params.id, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã xóa cấu hình KPI.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getSurgePlaybooks(req, res) {
    try {
      const data = await configService.getSurgePlaybooks();
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async updateSurgePlaybook(req, res) {
    try {
      const data = await configService.updateSurgePlaybook(req.params.code, req.body, extractActor(req));
      return res.status(200).json({ success: true, message: 'Đã cập nhật Playbook điều động.', data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  }
};

export default configController;
