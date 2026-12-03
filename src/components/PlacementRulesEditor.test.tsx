// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlacementOptions, PlacementRule, SkillCategory } from '../types';

const savePlacement = vi.fn();
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), savePlacement: (...a: unknown[]) => savePlacement(...a) }));

const { ApiError } = await import('../api/client');
const { PlacementRulesEditor } = await import('./PlacementRulesEditor');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS: PlacementOptions = {
  sections: [{ value: 'work', label: 'All work experience' }],
  names: [{ value: 'emraay solutions', label: 'Every entry with "Emraay Solutions"' }],
  entries: [{ value: 'work:arap tech | data analyst', label: 'Arap Tech | Data Analyst', section: 'WORK EXPERIENCE', kind: 'work' }],
};
const CATEGORIES: SkillCategory[] = [{ id: 'ai_tools', label: 'AI tools', skills: ['Claude', 'Cursor'] }];
const ONLY: PlacementRule = { id: 'aaaaaaaa', kind: 'only', skills: ['Claude'], categories: [], targets: [{ type: 'name', value: 'emraay solutions' }] };

let host: HTMLDivElement;
let root: Root;
let saved: string[][];

/** The editor inside a parent that keeps the draft, like the page does. */
function Harness({ initialDraft, rules = [] }: { initialDraft: PlacementRule[] | null; rules?: PlacementRule[] }) {
  const [draft, setDraft] = useState(initialDraft);
  return (
    <PlacementRulesEditor
      scope="software_developer" title="Skill placement" description="" rules={rules} draft={draft}
      draftExpires={draft ? new Date(0) : null} options={OPTIONS} categories={CATEGORIES}
      maxRules={7} maxSkills={20} maxTargets={10}
      onChange={setDraft} onDiscard={() => setDraft(null)} onSaved={(notes) => { saved.push(notes); setDraft(null); }}
    />
  );
}

async function mount(el: React.ReactElement) {
  await act(async () => root.render(el));
}
const q = (sel: string) => host.querySelector(sel);
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!;
const click = async (el: Element) => act(async () => { (el as HTMLElement).click(); });

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  saved = [];
  savePlacement.mockReset();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('PlacementRulesEditor', () => {
  it('shows the empty state, and Save is off with nothing changed', async () => {
    await mount(<Harness initialDraft={null} />);
    expect(host.textContent).toContain('No rules.');
    expect(button('Save placement').disabled).toBe(true);
    expect(host.textContent).toContain('0 of 7 rules');
  });

  it('a new rule says what it still needs and blocks Save', async () => {
    await mount(<Harness initialDraft={null} />);
    await click(button('Add rule'));
    expect(host.textContent).toContain('Add at least one skill or category.');
    expect(button('Save placement').disabled).toBe(true);
    await click(button('AI tools'));
    expect(host.textContent).toContain('Pick at least one place.');
    expect(button('AI tools').getAttribute('aria-pressed')).toBe('true');
  });

  it('flags two identical rules (skills compared without case) and blocks Save', async () => {
    await mount(<Harness initialDraft={[ONLY, { ...ONLY, id: 'bbbbbbbb', skills: ['claude'] }]} />);
    expect(host.querySelectorAll('.placement-rule.is-bad')).toHaveLength(2);
    expect(host.textContent).toContain('This rule is the same as another one.');
    expect(button('Save placement').disabled).toBe(true);
  });

  it('stops adding rules at the limit', async () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ ...ONLY, id: `0000000${i}`, skills: [`Skill ${i}`] }));
    await mount(<Harness initialDraft={seven} />);
    expect(button('Add rule').disabled).toBe(true);
  });

  it('saves the draft and clears it', async () => {
    savePlacement.mockResolvedValue({ rules: [ONLY], exceptions: [], notes: ['a note'] });
    await mount(<Harness initialDraft={[ONLY]} />);
    await click(button('Save placement'));
    expect(savePlacement).toHaveBeenCalledWith('software_developer', [ONLY], false);
    expect(saved).toEqual([['a note']]);
    expect(button('Save placement').disabled).toBe(true);
  });

  it('asks to confirm exceptions, then saves with confirmation', async () => {
    savePlacement
      .mockRejectedValueOnce(new ApiError(409, 'Confirm', undefined, undefined, undefined, undefined,
        { code: 'CONFIRM_EXCEPTIONS', exceptions: [{ message: 'Rule 2 wins over rule 1 for Claude.' }] }))
      .mockResolvedValueOnce({ rules: [ONLY], exceptions: [], notes: [] });
    await mount(<Harness initialDraft={[ONLY]} />);
    await click(button('Save placement'));
    expect((q('dialog') as HTMLDialogElement).open).toBe(true);
    expect(q('dialog')!.textContent).toContain('Rule 2 wins over rule 1 for Claude.');
    await click(button('Keep exceptions and save'));
    expect(savePlacement).toHaveBeenLastCalledWith('software_developer', [ONLY], true);
    expect(saved).toHaveLength(1);
  });

  it('shows the server\'s problems and marks the rules they name in this list only', async () => {
    savePlacement.mockRejectedValue(new ApiError(422, 'Some rules conflict or repeat each other.', undefined, undefined, undefined, undefined,
      { problems: [{ rules: ['rule 2', 'general rule 1'], message: 'Rule 2 repeats general rule 1.' }] }));
    await mount(<Harness initialDraft={[ONLY, { ...ONLY, id: 'bbbbbbbb', skills: ['Cursor'] }]} />);
    await click(button('Save placement'));
    expect(host.textContent).toContain('Rule 2 repeats general rule 1.');
    const rows = [...host.querySelectorAll('.placement-rule')];
    expect(rows.map((r) => r.classList.contains('is-bad'))).toEqual([false, true]);
    expect(saved).toHaveLength(0);
  });

  it('treats skill text as text', async () => {
    const odd = { ...ONLY, skills: ['<img src=x onerror=alert(1)>'] };
    await mount(<Harness initialDraft={[odd]} />);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('marks a place that is no longer in the resume', async () => {
    const gone = { ...ONLY, targets: [{ type: 'entry' as const, value: 'work:old job', label: 'Old Job', missing: true }] };
    await mount(<Harness initialDraft={[gone]} />);
    expect(host.textContent).toContain('Old Job (no longer in your resume)');
    expect(button('Save placement').disabled).toBe(true);
  });
});
