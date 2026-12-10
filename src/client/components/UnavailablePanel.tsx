import type { UnavailableState } from '../../shared/types.ts';

interface UnavailablePanelProps {
  unavailable: UnavailableState;
  onRetry?: () => void;
}

export function UnavailablePanel({ unavailable, onRetry }: UnavailablePanelProps) {
  return (
    <div className="unavailable-box">
      <h3>Verified Data Currently Unavailable — {unavailable.source_name}</h3>
      <p>{unavailable.reason}</p>
      <p className="muted">
        {unavailable.source_url && (
          <>Official Source:{' '}
            <a href={unavailable.source_url} target="_blank" rel="noreferrer">
              {unavailable.source_url}
            </a>
          </>
        )}
        {' · '}
        Last Successful Update:{' '}
        {unavailable.last_successful_update
          ? new Date(unavailable.last_successful_update).toLocaleString()
          : 'None recorded'}
        {' · '}
        Checked: {new Date(unavailable.checked_at).toLocaleString()}
      </p>
      {unavailable.retryable && onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Retry Live Check
        </button>
      )}
    </div>
  );
}
