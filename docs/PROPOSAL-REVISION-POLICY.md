# Proposal revision policy

P3-01 creates only owner-authored drafts. Drafts are editable until they enter a later lifecycle
state; no public token, email delivery, or `SENT` transition is available in this phase.

Once P3-02 sends a proposal, its commercial terms and proposed milestones are immutable. A requested
change creates a successor draft with an explicit revision link rather than overwriting the version
the prospect received. When the successor is sent, the previous public capability is revoked in the
same controlled lifecycle operation. Accepted and converted proposals therefore remain a stable
record of the terms that were accepted.

Only a safe token derivative may be stored for future public lookup. Raw capability tokens are never
persisted, returned by owner APIs, logged, or included in activity metadata.
