import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { setSkipResumeTypeWarning } from '../api/client';
import { useBaseResumes } from '../context/BaseResumesContext';
import { POSITION_LABELS, type PositionType } from '../types';
import { Dialog } from './Dialog';
import { FormattingReviewPanel } from './FormattingReviewPanel';

/**
 * What to ask before (or instead of) creating documents (docs/base-resume-uploads-plan.md §8, §9):
 * - missing_type: the job looks like a type the user has no base resume for (asked before creating)
 * - NO_BASE_RESUME / NAME_MISMATCH / FORMATTING_ISSUES: the API refused (409) and said why
 */
export type GenerationPromptState =
  | { kind: 'missing_type'; type: PositionType }
  | { kind: 'NO_BASE_RESUME'; type: PositionType; message: string }
  | { kind: 'NAME_MISMATCH'; type: PositionType; message: string }
  | { kind: 'FORMATTING_ISSUES'; type: PositionType; message: string };

export function GenerationPrompt({
  jobId, prompt, onClose, onCreate,
}: {
  jobId: string;
  prompt: GenerationPromptState | null;
  onClose: () => void;
  /** Create the documents, with these options. */
  onCreate: (opts: { resumeCategory?: PositionType; acknowledgeFormatting?: boolean; skipTypeCheck?: boolean }) => void;
}) {
  const navigate = useNavigate();
  const { resumes, refresh } = useBaseResumes();
  const [dontAsk, setDontAsk] = useState(false);
  const [fixing, setFixing] = useState(false);
  const uploaded = resumes.filter((r) => r.uploaded && !r.name_mismatch).map((r) => r.position_type);
  const [other, setOther] = useState<PositionType | ''>('');

  if (!prompt) return null;
  const label = POSITION_LABELS[prompt.type];
  const alternatives = uploaded.filter((t) => t !== prompt.type);
  const chosen = (other || alternatives[0]) as PositionType | undefined;

  const close = () => {
    setFixing(false);
    setDontAsk(false);
    onClose();
  };
  const rememberChoice = async () => {
    if (dontAsk) await setSkipResumeTypeWarning(jobId, true).catch(() => undefined);
  };
  const useOther = chosen && (
    <>
      {alternatives.length > 1 && (
        <select aria-label="Base resume to use instead" value={chosen} onChange={(e) => setOther(e.target.value as PositionType)}>
          {alternatives.map((t) => <option key={t} value={t}>{POSITION_LABELS[t]}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-secondary" onClick={async () => { await rememberChoice(); close(); onCreate({ resumeCategory: chosen, skipTypeCheck: true }); }}>
        Use my {POSITION_LABELS[chosen]} resume instead
      </button>
    </>
  );
  const upload = (
    <button type="button" className="btn btn-primary" onClick={() => { close(); navigate('/base-resumes'); }}>Upload one now</button>
  );
  const cancel = <button type="button" className="btn btn-secondary" onClick={close}>Cancel</button>;

  if (prompt.kind === 'missing_type' || prompt.kind === 'NO_BASE_RESUME') {
    return (
      <Dialog open title={`No ${label} base resume`} onClose={close} actions={<>{cancel}{useOther}{upload}</>}>
        <p>
          {prompt.kind === 'missing_type'
            ? `This looks like a ${label} job. You haven’t uploaded a ${label} base resume.`
            : prompt.message}
        </p>
        {prompt.kind === 'missing_type' && (
          <label className="checkbox-field" style={{ height: 'auto' }}>
            <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} /> Don’t ask again for this job
          </label>
        )}
      </Dialog>
    );
  }

  if (prompt.kind === 'NAME_MISMATCH') {
    return (
      <Dialog open title="Your name doesn’t match" onClose={close} actions={<>{cancel}<button type="button" className="btn btn-primary" onClick={() => { close(); navigate('/base-resumes'); }}>Go to base resumes</button></>}>
        <p>{prompt.message}</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      title="Formatting issues"
      onClose={close}
      actions={fixing ? <></> : (
        <>
          {cancel}
          <button type="button" className="btn btn-secondary" onClick={() => { close(); onCreate({ acknowledgeFormatting: true, skipTypeCheck: true }); }}>Create anyway</button>
          <button type="button" className="btn btn-primary" onClick={() => setFixing(true)}>Fix now</button>
        </>
      )}
    >
      {!fixing ? (
        <p>The base resume for <strong>{label}</strong> positions has formatting issues. They’ll appear in the generated resume too.</p>
      ) : (
        <FormattingReviewPanel
          type={prompt.type}
          onClose={() => setFixing(false)}
          onDone={() => { void refresh(); close(); onCreate({ skipTypeCheck: true }); }}
        />
      )}
    </Dialog>
  );
}
