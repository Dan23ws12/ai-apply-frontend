import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { setSkipResumeTypeWarning } from '../api/client';
import { useBaseResumes } from '../context/BaseResumesContext';
import { POSITION_LABELS, type PositionType } from '../types';
import { Dialog } from './Dialog';
import { FormattingReviewPanel } from './FormattingReviewPanel';

/** Options for creating the documents; kept across retries so a later dialog doesn't drop them. */
export interface GenerateOpts {
  resumeCategory?: PositionType;
  acknowledgeFormatting?: boolean;
  skipTypeCheck?: boolean;
}

/**
 * What to ask before (or instead of) creating documents (docs/base-resume-uploads-plan.md §8, §9):
 * - missing_type: the job looks like a type the user has no base resume for (asked before creating)
 * - NO_BASE_RESUME / NAME_MISMATCH / FORMATTING_ISSUES: the API refused (409) and said why
 * `opts` are the options of the attempt that led here; every retry starts from them.
 */
export type GenerationPromptState =
  | { kind: 'missing_type'; type: PositionType; opts: GenerateOpts }
  | { kind: 'NO_BASE_RESUME' | 'NAME_MISMATCH' | 'FORMATTING_ISSUES'; type: PositionType; message: string; opts: GenerateOpts };

export function GenerationPrompt({
  jobId, prompt, onClose, onCreate, onSkipSaved,
}: {
  jobId: string;
  prompt: GenerationPromptState | null;
  onClose: () => void;
  /** Create the documents, with these options. */
  onCreate: (opts: GenerateOpts) => void;
  /** "Don't ask again for this job" was saved, so the page can stop asking and hide the badge. */
  onSkipSaved: () => void;
}) {
  const navigate = useNavigate();
  const { resumes, refresh } = useBaseResumes();
  const [dontAsk, setDontAsk] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [other, setOther] = useState<PositionType | ''>('');

  if (!prompt) return null;
  const label = POSITION_LABELS[prompt.type];
  const uploaded = resumes.filter((r) => r.uploaded && !r.name_mismatch).map((r) => r.position_type);
  const alternatives = uploaded.filter((t) => t !== prompt.type);
  // A choice remembered from an earlier dialog only counts if it's still a valid alternative.
  const chosen = other && alternatives.includes(other) ? other : alternatives[0];

  /** Closes the dialog. "Don't ask again" is saved whichever way the dialog is left. */
  const close = () => {
    if (prompt.kind === 'missing_type' && dontAsk) {
      void setSkipResumeTypeWarning(jobId, true).then(onSkipSaved, () => undefined);
    }
    setFixing(false);
    setDontAsk(false);
    setOther('');
    onClose();
  };
  const retry = (extra: GenerateOpts) => {
    const opts = { ...prompt.opts, ...extra, skipTypeCheck: true };
    close(); // closes first, so a double click can't start two generations
    onCreate(opts);
  };

  const useOther = chosen && (
    <button type="button" className="btn btn-secondary" onClick={() => retry({ resumeCategory: chosen })}>
      Use my {POSITION_LABELS[chosen]} resume instead
    </button>
  );
  // With several other resumes, the choice is made in the dialog body, not squeezed between buttons.
  const otherPicker = chosen && alternatives.length > 1 && (
    <label className="field">
      <span className="field-label">Or use another base resume</span>
      <select value={chosen} onChange={(e) => setOther(e.target.value as PositionType)}>
        {alternatives.map((t) => <option key={t} value={t}>{POSITION_LABELS[t]}</option>)}
      </select>
    </label>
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
        {otherPicker}
        {prompt.kind === 'missing_type' && (
          <label className="checkbox-field" style={{ height: 'auto', alignSelf: 'flex-start' }}>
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
          <button type="button" className="btn btn-secondary" onClick={() => retry({ acknowledgeFormatting: true })}>Create anyway</button>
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
          onDone={() => { void refresh(); retry({}); }}
        />
      )}
    </Dialog>
  );
}
