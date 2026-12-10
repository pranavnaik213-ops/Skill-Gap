import type { DataProvenance } from '../../shared/types.ts';

interface ProvenanceBadgeProps {
  provenance: DataProvenance;
}

export function ProvenanceBadge({ provenance }: ProvenanceBadgeProps) {
  const statusClass =
    provenance.verification_status === 'verified'
      ? 'badge badge-verified'
      : provenance.verification_status === 'expired'
        ? 'badge badge-error'
        : 'badge badge-warn';

  return (
    <div className="provenance-bar">
      <span className={statusClass}>{provenance.verification_status.toUpperCase()}</span>
      <span>
        Source: <strong>{provenance.source_name}</strong> ({provenance.region})
      </span>
      <span>Retrieved: {new Date(provenance.retrieved_at).toLocaleString()}</span>
      <span>Last verified: {new Date(provenance.last_verified_at).toLocaleString()}</span>
      <span>Category: {provenance.data_category}</span>
      <span>Usage: {provenance.license_or_usage}</span>
      <a href={provenance.source_url} target="_blank" rel="noreferrer">
        Original Source
      </a>
    </div>
  );
}
