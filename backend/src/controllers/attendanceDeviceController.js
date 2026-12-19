import attendanceDeviceService from '../services/attendanceDeviceService.js';

const actorFrom = (req) => ({ ...(req.user || {}), ip: req.ip });

export const attendanceDeviceController = {
  async list(req, res) {
    try {
      return res.json({ success: true, data: await attendanceDeviceService.listDevices() });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async register(req, res) {
    try {
      return res.status(201).json({ success: true, data: await attendanceDeviceService.registerDevice(req.body, actorFrom(req)) });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async update(req, res) {
    try {
      return res.json({ success: true, data: await attendanceDeviceService.updateDevice(req.params.id, req.body, actorFrom(req)) });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async ingest(req, res) {
    try {
      const data = await attendanceDeviceService.ingest(req.get('x-device-token'), req.body);
      return res.status(202).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  }
};

export default attendanceDeviceController;
