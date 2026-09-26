import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useIncidents, useReports } from '../hooks/useRepositoryData.js';
import { repository } from '../repository/index.js';
import PageHeader from '../components/PageHeader.jsx';
import IncidentPriorityCard from '../components/IncidentPriorityCard.jsx';
import IncidentMap from '../components/IncidentMap.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { AlertTriangle, ArrowRight, ClipboardCheck, Map, Radio, ShieldCheck, Siren } from 'lucide-react';

const urgencyScore = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

function claimSummary(claim) {
  if (claim.value === 'rescued') return `${claim.sourceId || `Report ${claim.reportId}`} says people were rescued.`;
  return `${claim.sourceId || `Report ${claim.reportId}`} says people are still trapped or asking for help.`;
}

export default function DashboardPage() {
  const { data: incidents, error: incidentsError, loading: incidentsLoading, retry: retryIncidents } = useIncidents();
  const { data: reports, error: reportsError, loading: reportsLoading, retry: retryReports } = useReports();
  const [demoFeedback, setDemoFeedback] = useState('');
  const [restarting, setRestarting] = useState(false);
  const navigate = useNavigate();
  const error = incidentsError || reportsError;
  const loading = incidentsLoading || reportsLoading;
  const pendingReports = reports.filter(report => report.status === 'review' || report.status === 'hold');
  const sortedIncidents = [...incidents].sort((a, b) => {
    const urgency = (urgencyScore[b.intelligence?.urgency?.level] || 0) - (urgencyScore[a.intelligence?.urgency?.level] || 0);
    if (urgency) return urgency;
    return (b.contradictions?.filter(item => !item.resolved).length || 0) - (a.contradictions?.filter(item => !item.resolved).length || 0);
  });
  const requiresAttention = sortedIncidents.find(incident =>
    incident.contradictions?.some(conflict => !conflict.resolved) ||
    ['RAPID_VERIFY', 'DISPATCH_FOR_APPROVAL'].includes(incident.intelligence?.workflow?.workflow)
  );
  const attentionIncident = requiresAttention || sortedIncidents[0];
  const unresolvedConflict = attentionIncident?.contradictions?.find(conflict => !conflict.resolved);
  const evidenceQuestion = attentionIncident?.intelligence?.evidenceGaps?.[0]?.question || attentionIncident?.missingEvidence?.[0]?.question;

  const retry = () => Promise.all([retryIncidents(), retryReports()]);
  const seed = async () => {
    if (!repository.seedDemoData) return;
    try {
      await repository.seedDemoData();
      setDemoFeedback('Sample scenario loaded. Start by reviewing the urgent incident.');
    } catch (seedError) {
      setDemoFeedback(`Could not load the scenario: ${seedError.message}`);
    }
  };
  const restartDemo = async () => {
    setRestarting(true);
    setDemoFeedback('');
    try {
      await repository.resetDemo();
      setDemoFeedback('Sample scenario restored. Start by reviewing the urgent incident.');
    } catch (restartError) {
      setDemoFeedback(`Could not restore the scenario: ${restartError.message}`);
    } finally {
      setRestarting(false);
    }
  };

  const enhancedIncidents = incidents.map(incident => ({
    ...incident,
    hasConflicts: (incident.contradictions?.filter(conflict => !conflict.resolved).length ?? 0) > 0,
    pendingQuestions: incident.intelligence?.evidenceGaps?.map(gap => gap.question) ?? incident.missingEvidence?.map(gap => gap.question) ?? []
  }));
  const mapIncidents = enhancedIncidents;

  return (
    <div className="command-page home-page">
      <PageHeader
        title="Command center"
        subtitle="See what reports say, what still needs checking, and where to act next."
        stage="verify"
      />

      <section className="home-briefing" aria-labelledby="home-briefing-title">
        <div className="home-briefing__topline">
          <div>
            <span className="home-eyebrow">{repository.backendMode === 'demo' ? 'Sample scenario · Chennai' : 'Incident overview'}</span>
            <h2 id="home-briefing-title">
              {loading ? 'Preparing the incident picture…' : requiresAttention ? 'Start with the incident that needs attention' : incidents.length ? 'No urgent incident needs review' : 'No incident reports yet'}
            </h2>
            <p>ResQMap organizes reports and highlights disagreements. A person reviews the evidence before any response is approved.</p>
          </div>
          {repository.backendMode === 'demo' && !loading && incidents.length > 0 && (
            <button type="button" className="rescue-secondary-action" onClick={restartDemo} disabled={restarting}>
              {restarting ? 'Restoring…' : 'Restart sample scenario'}
            </button>
          )}
        </div>

        {!loading && !error && (
          <div className="home-briefing__counts" aria-label="Scenario summary">
            <span><strong>{reports.length}</strong> reports received</span>
            <span><strong>{incidents.length}</strong> incidents grouped</span>
            <span><strong>{pendingReports.length}</strong> reports awaiting review</span>
          </div>
        )}
        {demoFeedback && <p className="home-feedback" role="status">{demoFeedback}</p>}
      </section>

      <section className="home-flow" aria-label="How a response moves forward">
        <div><span className="home-flow__icon"><Radio size={17} /></span><div><strong>Reports arrive</strong><small>Separate accounts of an event</small></div></div>
        <ArrowRight className="home-flow__arrow" aria-hidden="true" size={17} />
        <div><span className="home-flow__icon"><ClipboardCheck size={17} /></span><div><strong>Evidence is checked</strong><small>Conflicts and missing facts stay visible</small></div></div>
        <ArrowRight className="home-flow__arrow" aria-hidden="true" size={17} />
        <div><span className="home-flow__icon"><ShieldCheck size={17} /></span><div><strong>A person decides</strong><small>Approval is required before action</small></div></div>
      </section>

      {loading ? (
        <LoadingState label="Loading reports and incidents" />
      ) : error ? (
        <ErrorState title="Incident overview unavailable" error={error} onRetry={retry} />
      ) : incidents.length === 0 ? (
        <EmptyState
          title="No incidents to review"
          message="Load the sample scenario to see how ResQMap groups reports and flags conflicting information."
          action={<button onClick={seed} className="rescue-primary-action"><Siren aria-hidden="true" size={17} /> Load sample scenario</button>}
        />
      ) : (
        <>
          {attentionIncident && (
            <section className="home-attention" aria-labelledby="home-attention-title">
              <div className="home-attention__heading">
                <span className="home-attention__flag">{requiresAttention ? <><AlertTriangle size={15} aria-hidden="true" /> Needs attention</> : <><Map size={15} aria-hidden="true" /> Incident to monitor</>}</span>
                <span className={`home-attention__urgency home-attention__urgency--${(attentionIncident.intelligence?.urgency?.level || 'medium').toLowerCase()}`}>
                  {attentionIncident.intelligence?.urgency?.level || 'Priority'} priority
                </span>
              </div>
              <div className="home-attention__body">
                <div className="home-attention__summary">
                  <h2 id="home-attention-title">{attentionIncident.title}</h2>
                  <p className="home-attention__location">{attentionIncident.locationLabel || attentionIncident.location?.name || 'Location not confirmed'}</p>
                  {unresolvedConflict ? (
                    <div className="home-conflict">
                      <strong>Why it needs review</strong>
                      <p>{unresolvedConflict.claims?.slice(0, 2).map(claimSummary).join(' ') || `${unresolvedConflict.label || 'Reports disagree'}; check the source reports.`}</p>
                    </div>
                  ) : (
                    <div className="home-conflict home-conflict--calm">
                      <strong>Why it needs review</strong>
                      <p>{attentionIncident.intelligence?.workflow?.reasons?.[0] || 'This incident needs a human review before a response decision.'}</p>
                    </div>
                  )}
                  {evidenceQuestion && <p className="home-next-question"><span>Next thing to confirm</span>{evidenceQuestion}</p>}
                  <Link className="rescue-primary-action" to={`/incidents/${attentionIncident.id}`}>
                    Review this incident <ArrowRight aria-hidden="true" size={16} />
                  </Link>
                </div>
                <div className="home-attention__map" aria-label="Map showing incident locations">
                  <IncidentMap incidents={mapIncidents} height="100%" />
                  <span><Map size={14} aria-hidden="true" /> Incident locations</span>
                </div>
              </div>
            </section>
          )}

          <section className="home-incidents" aria-labelledby="home-incidents-title">
            <div className="home-section-heading">
              <div><span className="home-eyebrow">At a glance</span><h2 id="home-incidents-title">Other incidents</h2></div>
              <Link to="/map">Open full map <ArrowRight size={14} aria-hidden="true" /></Link>
            </div>
            <div className="home-incident-list">
              {sortedIncidents.filter(incident => incident.id !== attentionIncident?.id).map(incident => (
                <IncidentPriorityCard
                  key={incident.id}
                  incident={enhancedIncidents.find(item => item.id === incident.id)}
                  onClick={() => navigate(`/incidents/${incident.id}`)}
                />
              ))}
              {sortedIncidents.length === 1 && <p className="home-single-incident">There are no other incidents in this scenario.</p>}
            </div>
          </section>

          {pendingReports.length > 0 && (
            <Link className="home-review-link" to="/review">
              <span><ClipboardCheck size={17} aria-hidden="true" /><strong>{pendingReports.length} reports still need review</strong></span>
              Review incoming reports <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        </>
      )}
    </div>
  );
}
