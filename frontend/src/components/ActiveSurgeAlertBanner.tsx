import React, { useState, useEffect } from 'react';
import { Button } from 'react-bootstrap';
import { ShieldAlert, PhoneCall, Clock, CheckCircle2, Activity, XCircle } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '../i18n/useTranslation';
import { useAuthStore } from '../store/authStore';
import { localizeClinicalPrefix } from '../utils/clinicalTitle';
import { surgeDispatchApi, SurgeDispatchSession, AlertLevel } from '../api/surgeDispatchApi';

interface ActiveSurgeAlertBannerProps {
  session: SurgeDispatchSession;
  onOpenCockpit: () => void;
  onResolve?: () => void;
}

function formatSecondsMMSS(totalSec: number): string {
  const abs = Math.max(0, Math.floor(Math.abs(totalSec)));
  const mins = String(Math.floor(abs / 60)).padStart(2, '0');
  const secs = String(abs % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export const ActiveSurgeAlertBanner: React.FC<ActiveSurgeAlertBannerProps> = ({
  session,
  onOpenCockpit
}) => {
  const { t, lang } = useTranslation();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selfMsg, setSelfMsg] = useState<string | null>(null);

  // Live 1-second SLA countdown
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const sessionId = session.dispatch_id || session.id || '';
  const activeResponders = Array.isArray(session.active_responders) && session.active_responders.length > 0
    ? session.active_responders
    : Array.isArray(session.candidates_snapshot)
      ? session.candidates_snapshot.filter(
          (c) => c && (c.call_status === 'CALLING' || c.call_status === 'ACCEPTED')
        )
      : [];
  const mySnapshotEntry = activeResponders.find((r) => r.staff_id === user?.employee_code);
  const isCurrentResponder =
    Boolean(user?.employee_code) &&
    session.status === 'IN_PROGRESS' &&
    (user?.employee_code === session.selected_staff_id ||
      mySnapshotEntry?.call_status === 'CALLING');

  const selfRespondMutation = useMutation({
    mutationFn: (response: 'ACCEPTED_15M' | 'ACCEPTED_30M' | 'REJECTED') =>
      surgeDispatchApi.selfRespond(sessionId, { response }),
    onSuccess: (_data, response) => {
      setSelfMsg(
        response === 'REJECTED'
          ? t('surge.banner.self_rejected')
          : `${t('surge.banner.self_accepted_prefix')} (${response === 'ACCEPTED_30M' ? (lang === 'en' ? '30m' : '30p') : (lang === 'en' ? '15m' : '15p')}).`
      );
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (err: any) => {
      setSelfMsg(err.response?.data?.message || err.message || t('surge.banner.self_err'));
    }
  });

  // Compute live SLA countdown against estimated_arrival_minutes
  const anchorTimeStr = session.acknowledged_at || session.created_at;
  const anchorMs = anchorTimeStr ? new Date(anchorTimeStr).getTime() : nowMs;
  const slaMinutes = Number(session.estimated_arrival_minutes || 15);
  const slaDeadlineMs = anchorMs + slaMinutes * 60 * 1000;
  const remainingSec = Math.floor((slaDeadlineMs - nowMs) / 1000);
  const isSlaBreached = !session.actual_clock_in_time && remainingSec < 0;

  const renderLevelPill = (level: AlertLevel) => {
    if (level === 'CODE_RED') {
      return (
        <span
          className="px-2 py-0.5 rounded-2 fw-semibold"
          style={{ fontSize: '11px', backgroundColor: '#dc2626', color: '#ffffff' }}
        >
          {t('surge.level.code_red')}
        </span>
      );
    }
    if (level === 'LEVEL_2_DISASTER') {
      return (
        <span
          className="px-2 py-0.5 rounded-2 fw-semibold"
          style={{ fontSize: '11px', backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}
        >
          {t('surge.level.level_2')}
        </span>
      );
    }
    return (
      <span
        className="px-2 py-0.5 rounded-2 fw-semibold"
        style={{ fontSize: '11px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}
      >
        {t('surge.level.level_1')}
      </span>
    );
  };

  const renderStatusText = (status: string, etaMinutes?: number) => {
    switch (status) {
      case 'ACCEPTED':
      case 'ACCEPTED_15M':
      case 'ACCEPTED_30M': {
        const is30m = status === 'ACCEPTED_30M' || etaMinutes === 30;
        return (
          <span className="text-success fw-medium">
            {is30m ? t('shifts.surge_resp_accepted_30m') : t('shifts.surge_resp_accepted_15m')}
          </span>
        );
      }
      case 'UNREACHABLE':
        return <span className="text-warning fw-medium">{t('shifts.surge_resp_unreachable')}</span>;
      case 'REJECTED':
        return <span className="text-danger fw-medium">{t('shifts.surge_resp_rejected')}</span>;
      case 'PENDING':
      default:
        return <span className="text-secondary fw-medium">{t('shifts.surge_resp_pending')}</span>;
    }
  };

  return (
    <div
      role="alert"
      className="px-3 py-2.5 rounded-3 mb-3 d-flex flex-column gap-2"
      style={{
        backgroundColor: '#fffafa',
        border: '1px solid #fecaca',
        borderLeft: '3px solid #dc2626'
      }}
    >
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div className="d-flex align-items-start gap-2.5" style={{ minWidth: 0, flex: '1 1 320px' }}>
          <ShieldAlert size={18} className="text-danger flex-shrink-0 mt-0.5" strokeWidth={1.8} />
          <div style={{ minWidth: 0 }}>
            {/* Row 1: Level + Dept + Live SLA + Reason */}
            <div className="d-flex align-items-center gap-2 flex-wrap">
              {renderLevelPill(session.alert_level)}
              <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                {session.department_name || session.department_code}
              </span>
              {session.actual_clock_in_time ? (
                <span
                  className="px-2 py-0.5 rounded-2 font-mono fw-medium"
                  style={{ fontSize: '11px', backgroundColor: '#ecfdf5', color: '#047857' }}
                >
                  {t('surge.banner.clocked_in')}
                </span>
              ) : (
                <span
                  className="px-2 py-0.5 rounded-2 font-mono fw-medium d-inline-flex align-items-center gap-1"
                  style={{
                    fontSize: '11px',
                    backgroundColor: isSlaBreached ? '#dc2626' : '#0f172a',
                    color: '#ffffff'
                  }}
                >
                  <Clock size={11} />
                  {isSlaBreached
                    ? `${t('surge.banner.sla_breached_prefix')}${formatSecondsMMSS(remainingSec)}`
                    : `${t('surge.banner.sla_remaining_prefix')} ${formatSecondsMMSS(remainingSec)}`}
                </span>
              )}
              <span className="text-secondary" style={{ fontSize: '12.5px' }}>
                - {session.reason}
              </span>
            </div>

            {/* Row 2: Responder(s) + Phone + Status */}
            <div
              className="text-muted mt-1 d-flex align-items-center gap-2 flex-wrap"
              style={{ fontSize: '12px' }}
            >
              <span>
                {t('surge.banner.calling')}{' '}
                <strong className="text-dark fw-medium">
                  {session.clinical_title_prefix &&
                  !/^(TS\.|ThS\.|BS\.|ĐD\.|CN\.|KTV\.)/i.test(session.responder_name || '')
                    ? `${localizeClinicalPrefix(session.clinical_title_prefix, lang)} `
                    : ''}
                  {session.responder_name || session.selected_staff_id || t('surge.banner.resident_fallback')}
                </strong>{' '}
                <span className="font-mono">({session.selected_staff_id})</span>
                {activeResponders.length > 1 && (
                  <>
                    <span
                      className="badge bg-danger-subtle text-danger border border-danger-subtle ms-1.5 font-mono"
                      style={{ fontSize: '10.5px' }}
                    >
                      +{activeResponders.length - 1}
                    </span>
                    <span className="ms-1.5 font-mono text-secondary" style={{ fontSize: '11px' }}>
                      ({activeResponders.filter((r) => r.call_status === 'ACCEPTED').length}/{activeResponders.length}{' '}
                      {t('surge.banner.multi_accepted_suffix')})
                    </span>
                  </>
                )}
              </span>
              {session.phone_contact && (
                <>
                  <span>|</span>
                  <a
                    href={`tel:${session.phone_contact}`}
                    className="text-danger fw-medium text-decoration-none d-inline-flex align-items-center gap-1 font-mono"
                  >
                    <PhoneCall size={12} />
                    <span>{session.phone_contact}</span>
                  </a>
                </>
              )}
              <span>|</span>
              {renderStatusText(session.response_status, session.estimated_arrival_minutes)}
            </div>
          </div>
        </div>

        <Button
          variant="danger"
          size="sm"
          className="fw-medium d-inline-flex align-items-center gap-1.5 flex-shrink-0 px-3 py-1.5"
          style={{ fontSize: '12.5px', borderRadius: '8px' }}
          onClick={onOpenCockpit}
        >
          <Activity size={14} />
          <span>{t('surge.banner.dispatch_btn')}</span>
        </Button>
      </div>

      {/* Two-Way Self-Acknowledge Bar (Shown to any active calling responder) */}
      {isCurrentResponder && mySnapshotEntry?.call_status !== 'ACCEPTED' && (session.response_status === 'PENDING' || mySnapshotEntry?.call_status === 'CALLING') && (
        <div className="border-top pt-2 d-flex flex-wrap align-items-center justify-content-between gap-2" style={{ borderColor: '#fecaca' }}>
          <span className="fw-medium text-danger" style={{ fontSize: '12px' }}>
            {t('surge.banner.direct_order_prefix')} ({user?.employee_code}):
          </span>
          <div className="d-flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="success"
              disabled={selfRespondMutation.isPending}
              onClick={() => selfRespondMutation.mutate('ACCEPTED_15M')}
              className="d-inline-flex align-items-center gap-1 fw-medium"
              style={{ fontSize: '12px', borderRadius: '8px' }}
            >
              <CheckCircle2 size={13} />
              <span>{t('surge.banner.accept_15m')}</span>
            </Button>
            <Button
              size="sm"
              variant="outline-success"
              disabled={selfRespondMutation.isPending}
              onClick={() => selfRespondMutation.mutate('ACCEPTED_30M')}
              className="d-inline-flex align-items-center gap-1 bg-white fw-medium"
              style={{ fontSize: '12px', borderRadius: '8px' }}
            >
              <Clock size={13} />
              <span>{t('surge.banner.accept_30m')}</span>
            </Button>
            <Button
              size="sm"
              variant="outline-danger"
              disabled={selfRespondMutation.isPending}
              onClick={() => selfRespondMutation.mutate('REJECTED')}
              className="d-inline-flex align-items-center gap-1 bg-white fw-medium"
              style={{ fontSize: '12px', borderRadius: '8px' }}
            >
              <XCircle size={13} />
              <span>{t('surge.banner.reject_escalate')}</span>
            </Button>
          </div>
        </div>
      )}

      {selfMsg && (
        <div
          className="text-dark fw-medium bg-white rounded-2 px-2.5 py-1.5 border"
          style={{ fontSize: '12px' }}
        >
          {selfMsg}
        </div>
      )}
    </div>
  );
};

export default ActiveSurgeAlertBanner;
