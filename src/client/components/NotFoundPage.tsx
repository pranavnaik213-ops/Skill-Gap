interface NotFoundPageProps {
  requestedPath: string;
  onNavigate: (path: string) => void;
}

export function NotFoundPage({ requestedPath, onNavigate }: NotFoundPageProps) {
  return (
    <section className="card not-found-card" aria-labelledby="not-found-title">
      <span className="status-badge status-disabled">404 — Page Not Found</span>
      <h2 id="not-found-title" style={{ marginTop: 12 }}>
        We couldn&apos;t find <code>{requestedPath}</code>
      </h2>
      <p className="muted">
        The page you requested does not exist or may have moved. Return to the learning studio to
        find a course and track your weekly skill progress.
      </p>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn-primary" onClick={() => onNavigate('/')}>
          Go to Home
        </button>
        <button type="button" className="btn-secondary" onClick={() => onNavigate('/skill-gap')}>
          Browse Learning Programs
        </button>
      </div>
    </section>
  );
}
