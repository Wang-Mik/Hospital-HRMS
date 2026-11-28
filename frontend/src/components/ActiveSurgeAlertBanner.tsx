import React, { useState, useEffect } from 'react';
import { Button } from 'react-bootstrap';
import { ShieldAlert, PhoneCall, Clock, CheckCircle2, Activity, XCircle } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '../i18n/useTranslation';
import { useAuthStore } from '../store/authStore';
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
  const { t } = useTranslation();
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
  const isCurrentResponder =
    Boolean(user?.employee_code) &&
    user?.employee_code === session.selected_staff_id &&
    session.status === 'IN_PROGRESS';

  const selfRespondMutation = useMutation({
    mutationFn: (response: 'ACCEPTED_15M' | 'ACCEPTED_30M' | 'REJECTED') =>
      surgeDispatchApi.selfRespond(sessionId, { response }),
    onSuccess: (_data, response) => {
      setSelfMsg(
        response === 'REJECTED'
          ? 'Đã từ chối - Hệ thống tự động chuyển sang ứng viên dự phòng kế tiếp.'
          : `Đã xác nhận nhận lệnh (${response === 'ACCEPTED_30M' ? '30p' : '15p'}).`
      );
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (err: any) => {
      setSelfMsg(err.response?.data?.message || err.message || 'Không thể gửi phản hồi.');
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
          Báo động đỏ
        </span>
      );
    }
    if (level === 'LEVEL_2_DISASTER') {
      return (
        <span
          className="px-2 py-0.5 rounded-2 fw-semibold"
          style={{ fontSize: '11px', backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}
        >
          Mức 2 - Liên khoa
        </span>
      );
    }
    return (
      <span
        className="px-2 py-0.5 rounded-2 fw-semibold"
        style={{ fontSize: '11px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}
      >
        Mức 1 - Nội bộ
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
                  Đã chấm công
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
                    ? `Quá hạn +${formatSecondsMMSS(remainingSec)}`
                    : `SLA còn ${formatSecondsMMSS(remainingSec)}`}
                </span>
              )}
              <span className="text-secondary" style={{ fontSize: '12.5px' }}>
                - {session.reason}
              </span>
            </div>

            {/* Row 2: Responder + Phone + Status + QĐ 73 */}
            <div
              className="text-muted mt-1 d-flex align-items-center gap-2 flex-wrap"
              style={{ fontSize: '12px' }}
            >
              <span>
                Đang gọi:{' '}
                <strong className="text-dark fw-medium">
                  {session.clinical_title_prefix &&
                  !/^(TS\.|ThS\.|BS\.|ĐD\.|CN\.|KTV\.)/i.test(session.responder_name || '')
                    ? `${session.clinical_title_prefix} `
                    : ''}
                  {session.responder_name || session.selected_staff_id || 'Cán bộ trực thường trú'}
                </strong>{' '}
                <span className="font-mono">({session.selected_staff_id})</span>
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
              {session.qd73_allowance && (
                <>
                  <span>|</span>
                  <span className="font-mono text-secondary">
                    QĐ 73: ~{Number(session.qd73_allowance.estimated_allowance_vnd).toLocaleString('vi-VN')}đ
                  </span>
                </>
              )}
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
          <span>Điều phối</span>
        </Button>
      </div>

      {/* Two-Way Self-Acknowledge Bar (Only shown to the dispatched responder) */}
      {isCurrentResponder && session.response_status === 'PENDING' && (
        <div className="border-top pt-2 d-flex flex-wrap align-items-center justify-content-between gap-2" style={{ borderColor: '#fecaca' }}>
          <span className="fw-medium text-danger" style={{ fontSize: '12px' }}>
            Lệnh điều động gửi trực tiếp cho bạn ({user?.employee_code}):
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
              <span>Nhận lệnh (15p)</span>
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
              <span>Nhận lệnh (30p)</span>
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
              <span>Từ chối (Chuyển tầng)</span>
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
