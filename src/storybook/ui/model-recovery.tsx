import { useEffect, useState, type ReactNode } from 'react';
import { getNimiShell, type NimiShellElement, type NimiShellEvents } from '@nimiplatform/app-shell';
import { STORYBOOK_MAIN_AI_SLOT_ID } from '../../shell/ai/storybook-ai-requirements.js';

export function watchTextModelChanges(shell: NimiShellElement, update: (ready: boolean) => void) {
  function onSlotChange({ detail }: NimiShellEvents['nimi:slot-change']) {
    if (detail.slotId !== STORYBOOK_MAIN_AI_SLOT_ID) return;
    const slot = detail.slot;
    update(slot?.slotId === STORYBOOK_MAIN_AI_SLOT_ID && slot.source !== 'unset'
      && ['local-configured', 'cloud-configured', 'external-configured'].includes(slot.posture));
  }
  shell.addEventListener('nimi:slot-change', onSlotChange);
  return () => shell.removeEventListener('nimi:slot-change', onSlotChange);
}

function TextModelStatus({ shell, children }: { shell: NimiShellElement; children: ReactNode }) {
  const [updated, setUpdated] = useState(false);
  useEffect(() => watchTextModelChanges(shell, setUpdated), [shell]);
  return updated ? <span role="status">文字模型已更新，可以重试。</span> : children;
}

export function ModelRecovery({ reason }: { reason: unknown }) {
  if (reason !== 'ai-binding-missing' && reason !== 'ai-config-changed') return null;
  const shell = getNimiShell();
  if (!shell) return null;
  return (
    <TextModelStatus shell={shell}>
      <button type="button" className="sb-quiet-button"
        onClick={() => shell.openCenter({ section: 'models', slotId: STORYBOOK_MAIN_AI_SLOT_ID })}>
        选择文字模型
      </button>
    </TextModelStatus>
  );
}
