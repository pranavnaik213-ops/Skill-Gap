interface LegalPageProps {
  onNavigate: (path: string) => void;
}

export function TermsPage({ onNavigate }: LegalPageProps) {
  return (
    <article className="card legal-page">
      <div className="legal-header">
        <h2>Terms &amp; Conditions</h2>
        <p className="muted">Effective Date: December 5, 2026</p>
      </div>

      <h3>1. Acceptance of Terms</h3>
      <p>
        By accessing or creating an account on SkillPath, you agree to these Terms &amp; Conditions
        and our Privacy Policy.
      </p>

      <h3>2. Strict Data Integrity Policy</h3>
      <p>
        SkillPath links to real learning programs from their providers and records the progress you
        enter. Skill levels and study time are self-reported; SkillPath does not issue grades,
        credentials, or guarantees of employment or skill mastery.
      </p>

      <h3>3. Acceptable Use &amp; Bot Protection</h3>
      <p>
        You agree not to attempt unauthorized access to the Administrator Portal, bypass rate
        limits, or submit automated spam.
      </p>

      <h3>4. External Links</h3>
      <p>
        SkillPath links to external learning-provider websites. We are not responsible for
        third-party course content, availability, or privacy practices.
      </p>

      <h3>5. Account Governance</h3>
      <p>
        Platform administrators may suspend or disable accounts that violate these terms or pose a
        security risk. All administrative actions are recorded in the platform audit log.
      </p>

      <div style={{ marginTop: 20 }}>
        <button type="button" className="btn-primary" onClick={() => onNavigate('/')}>
          ← Back to SkillPath
        </button>
      </div>
    </article>
  );
}
