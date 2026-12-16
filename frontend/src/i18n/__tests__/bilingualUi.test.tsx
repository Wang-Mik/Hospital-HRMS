import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { translations } from '../translations';
import { useLanguageStore } from '../useLanguageStore';
import { getLocaleForLang } from '../useTranslation';
import {
  getClinicalTitlePrefix,
  localizeClinicalPrefix,
  formatClinicalName
} from '../../utils/clinicalTitle';
import {
  getShiftCategoryLabel,
  getRoleAwareShiftLabel
} from '../../constants/shiftCategories';
import { ActiveSurgeAlertBanner } from '../../components/ActiveSurgeAlertBanner';
import { useAuthStore } from '../../store/authStore';
import type { SurgeDispatchSession } from '../../api/surgeDispatchApi';

vi.mock('../../api/axiosClient', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: { data: [] } }),
    post: vi.fn()
  }
}));

const VIET_DIACRITICS_REGEX =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('Bilingual UI & i18n Parity Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useLanguageStore.getState().setLanguage('vi');
  });

  afterEach(() => {
    useLanguageStore.getState().setLanguage('vi');
  });

  it('maintains 100% key parity between vi and en dictionaries with no Vietnamese leaks in en', () => {
    const viKeys = Object.keys(translations.vi).sort();
    const enKeys = Object.keys(translations.en).sort();

    expect(enKeys).toEqual(viKeys);

    const allowedVietnameseLabels = new Set(['common.vietnamese', 'settings.lang_vi_label']);
    const leakingEnEntries = enKeys.filter((k) => {
      if (allowedVietnameseLabels.has(k)) return false;
      const val = (translations.en as Record<string, string>)[k];
      return VIET_DIACRITICS_REGEX.test(val);
    });

    expect(leakingEnEntries).toEqual([]);
  });

  it('switches language store, document attributes, and Intl locale between vi and en', () => {
    expect(useLanguageStore.getState().lang).toBe('vi');
    expect(getLocaleForLang('vi')).toBe('vi-VN');
    expect(document.documentElement.lang).toBe('vi');

    useLanguageStore.getState().setLanguage('en');
    expect(useLanguageStore.getState().lang).toBe('en');
    expect(getLocaleForLang('en')).toBe('en-US');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toContain('Clinical Workforce');
  });

  it('localizes clinical title prefixes and clinician names accurately in vi and en', () => {
    expect(getClinicalTitlePrefix('DOCTOR', 'PHD', null, 'vi')).toBe('TS.BS.');
    expect(getClinicalTitlePrefix('DOCTOR', 'PHD', null, 'en')).toBe('MD, PhD');
    expect(localizeClinicalPrefix('ĐD.CKI.', 'en')).toBe('Spec. RN');
    expect(localizeClinicalPrefix('KTV.', 'en')).toBe('Tech');

    expect(
      formatClinicalName('Nguyen Van A', {
        role: 'DOCTOR',
        degreeLevel: 'MASTER',
        lang: 'en'
      })
    ).toBe('MSc, MD Nguyen Van A');
  });

  it('localizes shift category labels and role-aware clinical duties for en mode', () => {
    expect(getShiftCategoryLabel('CA3', 'vi')).toBe('Ca 3: Trực Đêm');
    expect(getShiftCategoryLabel('CA3', 'en')).toBe('Shift 3: Night Duty');

    expect(getRoleAwareShiftLabel('OFFICE', 'DOCTOR', 'DEP-NOI', 'en')).toBe(
      'Outpatient Clinical Hours'
    );
    expect(getRoleAwareShiftLabel('CA1', 'NURSE', 'DEP-HSTC', 'en')).toBe(
      'Shift 1: Morning (Ward Care)'
    );
    expect(getRoleAwareShiftLabel('CA3', 'TECHNICIAN', 'DEP-CLS', 'en')).toBe(
      'Shift 3: 24/7 Lab/Imaging Night Duty'
    );
  });

  it('renders ActiveSurgeAlertBanner completely in English when language is switched to en', () => {
    useLanguageStore.getState().setLanguage('en');

    useAuthStore.setState({
      user: {
        id: '2',
        employee_code: 'EMP-DOC-002',
        role: 'DOCTOR',
        department_code: 'DEP-NOI'
      } as any,
      isAuthenticated: true
    });

    const mockSession: SurgeDispatchSession = {
      id: 'surge-en-1',
      dispatch_id: 'surge-en-1',
      department_code: 'DEP-HSTC',
      department_name: 'Intensive Care Unit',
      alert_level: 'CODE_RED',
      reason: 'Mass casualty ER overload',
      status: 'IN_PROGRESS',
      selected_staff_id: 'EMP-DOC-002',
      clinical_title_prefix: 'BS.',
      responder_name: 'Nguyen Van C',
      phone_contact: '0908123456',
      response_status: 'PENDING',
      estimated_arrival_minutes: 15,
      qd73_allowance: {
        legal_basis: 'QD 73/2011/QD-TTg',
        alert_level: 'CODE_RED',
        role_bucket: 'DOCTOR',
        estimated_allowance_vnd: 450000
      },
      created_at: new Date().toISOString()
    };

    renderWithQuery(
      <ActiveSurgeAlertBanner session={mockSession} onOpenCockpit={vi.fn()} />
    );

    expect(screen.getByText(/SLA remaining/i)).toBeInTheDocument();
    expect(screen.queryByText(/Decree 73:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/450,000 VND/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Dr\. Nguyen Van C/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Accept \(15m\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Decline \(Escalate\)/i })).toBeInTheDocument();
  });
});
