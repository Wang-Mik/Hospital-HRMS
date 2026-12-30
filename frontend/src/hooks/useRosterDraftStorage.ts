import { useEffect, useState, useCallback } from 'react';

export interface PolicyConstraintsDraft {
  max_night_shifts_per_staff: number | '';
  fairness_mode: 'BALANCED_30D' | 'PROTECT_FATIGUED' | 'MINIMIZE_NIGHT_SPREAD';
  strict_11h_turnaround: boolean;
  avoid_staff_dates: Array<{ staff_id: string; date: string; shift_type?: string }>;
  pin_staff_shifts: Array<{ staff_id: string; date: string; shift_type: string }>;
}

export interface PersistedRosterDraftPayload {
  version: 1;
  savedAt: string;
  departmentCode: string;
  rotateForm: {
    rotation_model: '3CA_4KIP' | '2CA_3KIP' | 'HYBRID_OFFICE_NIGHT';
    department_code: string;
    start_date: string;
    end_date: string;
    min_doctors: number;
    min_nurses: number;
    min_technicians: number;
    use_per_shift_crew?: boolean;
    min_crew_by_shift?: Partial<
      Record<'MORNING' | 'AFTERNOON' | 'NIGHT' | 'ON_CALL', { DOCTOR: number; NURSE: number; TECHNICIAN: number }>
    >;
    enable_auto_backfill: boolean;
    hybrid_night_slot_mode?: 'NIGHT_21_07' | 'NIGHT_1630_0730';
    hybrid_weekend_24h?: boolean;
    hybrid_min_day_office?: number;
    exclude_dates?: string[];
  };
  policyConstraints: PolicyConstraintsDraft;
  selectedStaffForRotate: string[];
  rotatePreviewData: any | null;
  reviewStatuses: Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'>;
}

export function buildRosterDraftStorageKey(employeeCode: string, departmentCode: string): string {
  return `hrms_roster_draft_v1:${employeeCode || 'GUEST'}:${departmentCode || 'DEP-HSTC'}`;
}

export function useRosterDraftStorage(employeeCode: string, departmentCode: string) {
  const storageKey = buildRosterDraftStorageKey(employeeCode, departmentCode);
  const [restoredDraft, setRestoredDraft] = useState<PersistedRosterDraftPayload | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        setRestoredDraft(null);
        return;
      }
      const parsed = JSON.parse(raw) as PersistedRosterDraftPayload;
      if (parsed && parsed.version === 1 && parsed.rotatePreviewData?.shifts?.length > 0) {
        setRestoredDraft(parsed);
      } else {
        setRestoredDraft(null);
      }
    } catch {
      setRestoredDraft(null);
    }
  }, [storageKey]);

  const saveDraft = useCallback(
    (payload: Omit<PersistedRosterDraftPayload, 'version' | 'savedAt' | 'departmentCode'>) => {
      if (!payload.rotatePreviewData?.shifts?.length) return;
      const toStore: PersistedRosterDraftPayload = {
        version: 1,
        savedAt: new Date().toISOString(),
        departmentCode,
        ...payload
      };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(toStore));
      } catch {
        // Ignore quota exceeded silently
      }
    },
    [storageKey, departmentCode]
  );

  const clearDraft = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage access errors
    }
    setRestoredDraft(null);
  }, [storageKey]);

  const dismissRecoveryBanner = useCallback(() => {
    setRestoredDraft(null);
  }, []);

  return {
    storageKey,
    restoredDraft,
    saveDraft,
    clearDraft,
    dismissRecoveryBanner
  };
}
