interface LegalPageProps {
  onNavigate: (path: string) => void;
}

export function PrivacyPolicyPage({ onNavigate }: LegalPageProps) {
  return (
    <article className="card legal-page">
      <div className="legal-header">
        <h2>Privacy Policy</h2>
        <p className="muted">Effective Date: December 5, 2026</p>
      </div>

      <h3>1. Information We Collect</h3>
      <p>
        When you create a SkillPath account, we store your display name, email address, and a
        salted <code>scrypt</code> cryptographic hash of your password. We never store plaintext
        passwords, and we never expose credentials or secrets in client-side code.
      </p>

      <h3>2. Activity &amp; Learning Records</h3>
      <p>
        Your selected learning programs, skill baselines and targets, weekly checklist progress,
        logged study sessions, project evidence titles and notes (including any links you add),
        personal study schedules, certification objective checklists, and weekly self-assessment
        ratings and reflections are stored strictly for your authenticated workspace. Skill ratings,
        evidence, and objective check-offs are self-reported, not independently graded or verified
        by SkillPath. Progress CSV exports are generated in your browser when you request them.
        Per our Strict Data Integrity Policy, SkillPath
        never fabricates or alters your learning metrics.
      </p>

      <h3>3. Cookies &amp; First-Party Analytics</h3>
      <p>
        SkillPath uses essential browser storage solely to maintain your authenticated session
        token. First-party page view and CTA analytics are disabled by default and are only
        recorded if you click <strong>Accept All</strong> on the cookie consent banner. We do not
        use third-party advertising trackers.
      </p>

      <h3>4. External Data Sources</h3>
      <p>
        The course catalogue links to external learning providers. When you open a provider link,
        that provider’s own privacy practices apply to activity on its site.
      </p>

      <h3>5. Your Rights &amp; Controls</h3>
      <p>
        You may sign out at any time to revoke your active session token. Administrators can
        disable accounts or review security audit logs in accordance with platform governance.
      </p>

      <div style={{ marginTop: 20 }}>
        <button type="button" className="btn-primary" onClick={() => onNavigate('/')}>
          ← Back to SkillPath
        </button>
      </div>
    </article>
  );
}
