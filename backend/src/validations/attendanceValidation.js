import { z } from 'zod';
import { clinicalDateTimeSchema } from './commonValidation.js';

export const clockInSchema = z.object({
  staff_id: z.string({ required_error: 'staff_id is mandatory' }).trim().min(1, 'staff_id is mandatory'),
  shift_id: z.union([z.string().trim(), z.number().int()]).optional().nullable(),
  clock_in_method: z
    .enum(
      ['BIOMETRIC', 'RFID_CARD', 'MOBILE_GEOFENCE', 'KIOSK_TERMINAL', 'MANUAL_OVERRIDE', 'WEB', 'KIOSK', 'RFID'],
      {
        errorMap: () => ({ message: 'Invalid clock_in_method' })
      }
    )
    .default('KIOSK_TERMINAL'),
  clock_in_time: clinicalDateTimeSchema.optional().nullable(),
  device_id: z.string().trim().max(36).optional().nullable(),
  device_code: z.string().trim().max(50).optional().nullable(),
  device_location: z.string().trim().max(200).optional().nullable()
});

export const createDeviceSchema = z.object({
  device_code: z.string({ required_error: 'Mã máy chấm công là bắt buộc' }).trim().min(2).max(50),
  device_name: z.string({ required_error: 'Tên máy chấm công là bắt buộc' }).trim().min(2).max(150),
  location_name: z.string({ required_error: 'Vị trí đặt máy là bắt buộc' }).trim().min(2).max(200),
  department_code: z.string().trim().max(50).optional().nullable(),
  clock_method: z.enum(['BIOMETRIC', 'RFID_CARD', 'KIOSK_TERMINAL', 'MOBILE_GEOFENCE']).default('BIOMETRIC'),
  is_active: z.boolean().optional().default(true),
  notes: z.string().trim().max(255).optional().nullable()
});

export const submitAdjustmentSchema = z.object({
  attendance_id: z.string().trim().max(36).optional().nullable(),
  shift_id: z.string().trim().max(36).optional().nullable(),
  staff_id: z.string().trim().min(1).optional(),
  device_id: z.string().trim().max(36).optional().nullable(),
  requested_clock_in: clinicalDateTimeSchema,
  requested_clock_out: clinicalDateTimeSchema.optional().nullable(),
  adjustment_type: z.enum(['FIX_TIME', 'MISSED_PUNCH', 'EXCUSED_LATE']).default('FIX_TIME'),
  reason: z.string({ required_error: 'Vui lòng nhập lý do sửa công' }).trim().min(3).max(1000)
});

export const reviewAdjustmentSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewer_feedback: z.string({ required_error: 'Vui lòng nhập phản hồi xử lý' }).trim().min(2).max(1000)
});

export const clockOutSchema = z.object({
  clock_out_time: clinicalDateTimeSchema.optional(),
  handover_notes: z.string().trim().max(5000).optional().nullable(),
  is_overrun: z.boolean().default(false),
  overrun_minutes: z.coerce.number().int().min(0).default(0),
  overrun_reason: z.string().trim().max(255).optional().nullable(),
  clinical_case_ref: z.string().trim().max(100).optional().nullable()
});

export const kioskCheckoutSchema = z.object({
  staff_id: z.string({ required_error: 'staff_id is mandatory' }).trim().min(1, 'staff_id is mandatory'),
  shift_id: z.union([z.string().trim(), z.number().int()], {
    required_error: 'shift_id is mandatory'
  }),
  is_overrun: z.boolean().default(false),
  overrun_minutes: z.coerce.number().int().min(0).default(0),
  overrun_reason: z.string().trim().max(255).optional().nullable(),
  clinical_case_ref: z.string().trim().max(100).optional().nullable()
});
