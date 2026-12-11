import { useMemo, useState } from 'react';
import { Surface, Button, StatusBadge, InlineAlert, nimiToast } from '@nimiplatform/kit/ui';
import {
  createEditLog,
  applyEdit,
  undoEdit,
  redoEdit,
  canUndo,
  canRedo,
  createRegenerationRequest,
  markRegeneration,
  runFullDiagnostics,
  flattenDiagnostics,
  type EditLog,
  type RegenerationScope,
  type RegenerationRequest,
} from '../../engine/index.js';
import { runBibleDraft } from '../../ai/storybook-runtime.js';
import { type StoredProjectRecord } from '../../store/storybook-store.js';
import { projectEditor } from '../../store/content-editors.js';

const scopeLabels: Record<RegenerationScope, string> = {
  'bible-slice': '世界概述',
  segment: '片段',
  node: '节点',
  asset: '素材',
  scene: '场景',
  chapter: '章节',
  'source-scene': '原文场景',
  branch: '分支',
  'source-structure': '原文结构',
};
const statusLabels = { queued: '待处理', executed: '已更新', failed: '未完成', deferred: '留待手动处理' };

function nowIso(): string {
  return new Date().toISOString();
}

export function StudioAdvanced({ record, busy, onUpdate }: { record: StoredProjectRecord; busy: boolean; onUpdate: (change: (current: StoredProjectRecord) => StoredProjectRecord) => Promise<void> }) {
  const [log, setLog] = useState<EditLog>(() => createEditLog(record.project.id));
  const [worldDraft, setWorldDraft] = useState(record.truthPackage.bible?.worldSummary ?? '');
  const [editError, setEditError] = useState<string | null>(null);

  const [scope, setScope] = useState<RegenerationScope>('bible-slice');
  const [target, setTarget] = useState('');
  const summary = record.truthPackage.bible?.worldSummary ?? '';
  const summaryChanged = summary !== worldDraft;
  const targetRef = scope === 'bible-slice' ? record.truthPackage.bible?.ref : target.trim();
  const [regenBusy, setRegenBusy] = useState(false);

  const regenerationRequests = record.regenerationRequests ?? [];

  const diagnostics = useMemo(() => runFullDiagnostics({ pkg: record.truthPackage }), [record.truthPackage]);
  const findings = flattenDiagnostics(diagnostics);

  async function commitEdit(nextSummary = worldDraft, request?: RegenerationRequest) {
    setEditError(null);
    const pkg = record.truthPackage;
    if (!pkg.bible) { setEditError('请先创建故事设定。'); return; }
    const result = applyEdit({
      pkg,
      log,
      edit: { targetRef: pkg.bible.ref, targetKind: 'bible', operation: 'update-text', before: pkg.bible.worldSummary, after: nextSummary, baseVersion: pkg.version, note: '编辑世界概述' },
      mutate: (p) => (p.bible ? { ...p, bible: { ...p.bible, worldSummary: nextSummary } } : p),
      now: nowIso(),
    });
    if (!result.ok) { setEditError(`${result.code}: ${result.message}`); return; }
    await onUpdate(current => {
      if (current.truthPackage.version !== pkg.version) throw new Error('设定已更新，请重新查看后提交。你的输入仍保留。');
      const updatedAt = nowIso();
      const updated = { ...current, truthPackage: result.value.pkg, project: { ...current.project, updatedAt } };
      if (!request) return updated;
      const completed = markRegeneration(request, 'executed', '世界概述已更新。', updatedAt);
      return { ...updated, regenerationRequests: current.regenerationRequests?.map(item => item.id === request.id ? completed : item) };
    });
    setWorldDraft(nextSummary);
    setLog(result.value.log);
    if (request) nimiToast.success('世界概述已更新。可以撤销本次修改。');
  }

  async function doUndo() {
    const next = undoEdit(log, record.truthPackage);
    await onUpdate(current => {
      if (current.truthPackage.version !== record.truthPackage.version) throw new Error('设定已更新，请重新查看后撤销。');
      return { ...current, truthPackage: next.pkg };
    });
    setLog(next.log);
    setWorldDraft(next.pkg.bible?.worldSummary ?? '');
  }

  async function doRedo() {
    const next = redoEdit(log, record.truthPackage);
    await onUpdate(current => {
      if (current.truthPackage.version !== record.truthPackage.version) throw new Error('设定已更新，请重新查看后重做。');
      return { ...current, truthPackage: next.pkg };
    });
    setLog(next.log);
    setWorldDraft(next.pkg.bible?.worldSummary ?? '');
  }

  async function requestRegen() {
    if (!targetRef) return;
    const feedbackRefs = record.memory.feedbackPatches.filter(p => p.kind === 'preference').map(p => p.id);
    const result = createRegenerationRequest({ pkg: record.truthPackage, scope, targetRef, reason: '创作者请求修改'+scopeLabels[scope], feedbackPatchRefs: feedbackRefs, now: nowIso() });
    if (!result.ok) { nimiToast.danger(`${result.code}: ${result.message}`); return; }
    const request = scope === 'bible-slice'
      ? result.value
      : markRegeneration(result.value, 'deferred', '此项需手动修改。', nowIso());
    await onUpdate(current => ({ ...current, regenerationRequests: [...(current.regenerationRequests ?? []), request] }));
    nimiToast.success(scope === 'bible-slice' ? '已添加世界概述重写请求。' : '已记录待手动修改的内容。');
  }

  async function executeRegen(request: RegenerationRequest) {
    setEditError(null);
    setRegenBusy(true);
    try {
      await projectEditor(record.project.id).run('regeneration', async () => {
        const pkg = record.truthPackage;
        if (request.targetRef !== pkg.bible?.ref || request.baseVersion !== pkg.version) {
          throw new Error('故事设定已变化。请检查现有内容，重新添加重写请求。');
        }
        const prefs = record.memory.feedbackPatches
          .filter(p => p.kind === 'preference' && request.feedbackPatchRefs.includes(p.id))
          .map(p => p.note).filter(Boolean);
        const styleHint = prefs.length ? '请遵循以下已采纳偏好：' + prefs.join('；') : undefined;
        const premise = pkg.bible.premise || pkg.scenarioFrame?.background || record.project.name;
        const outcome = await runBibleDraft({ projectId: record.project.id, premise, styleHint });
        if (!outcome.ok) {
          const failed = markRegeneration(request, 'failed', outcome.actionHint, nowIso());
          await onUpdate(current => ({ ...current, regenerationRequests: current.regenerationRequests?.map(
            item => item.id === failed.id ? failed : item,
          ) }));
          return;
        }
        await commitEdit(outcome.value, request);
      });
    } catch (error) {
      setEditError(error instanceof Error ? error.message : '重写未完成，请重试。');
    } finally {
      setRegenBusy(false);
    }
  }

  return (
    <>
      <Surface className="sb-section" material="glass-regular" tone="panel">
        <div className="sb-section__head">
          <div>
            <h2>编辑世界概述</h2>
            <p>保存后会更新故事设定。重新生成或发布前，请检查引用这段设定的章节。</p>
          </div>
          <div className="sb-chip-row">
            <StatusBadge tone="neutral">已记录 {log.operations.length} 次编辑</StatusBadge>
            <StatusBadge tone="info">truth v{record.truthPackage.version}</StatusBadge>
          </div>
        </div>
        <div className="sb-field">
          <label htmlFor="sb-world-edit">世界概述</label>
          <textarea id="sb-world-edit" className="sb-textarea" disabled={busy || regenBusy} value={worldDraft} onChange={(event) => setWorldDraft(event.target.value)} />
        </div>
        {editError ? <InlineAlert tone="warning"><div className="runtime-alert-copy"><strong>编辑失败</strong><span>{editError}</span></div></InlineAlert> : null}
        <div className="sb-actions">
          <Button type="button" tone="primary" size="sm" disabled={!summaryChanged || busy || regenBusy} onClick={() => void commitEdit().catch(e => setEditError(e instanceof Error ? e.message : '保存失败。'))}>提交编辑</Button>
          <Button type="button" tone="secondary" size="sm" disabled={busy || regenBusy || summaryChanged || !canUndo(log)} onClick={() => void doUndo().catch(e => setEditError(e instanceof Error ? e.message : '保存失败。'))}>撤销</Button>
          <Button type="button" tone="secondary" size="sm" disabled={busy || regenBusy || summaryChanged || !canRedo(log)} onClick={() => void doRedo().catch(e => setEditError(e instanceof Error ? e.message : '保存失败。'))}>重做</Button>
        </div>
      </Surface>

      <Surface className="sb-section" material="glass-regular" tone="panel">
        <div className="sb-section__head">
          <div>
            <h2>修改计划</h2>
            <p>可以用已采纳的偏好重写世界概述。其他内容只能记录为手动修改项。</p>
          </div>
        </div>
        <div className="sb-form">
          <div className="sb-field">
            <label htmlFor="sb-regen-scope">范围</label>
            <select id="sb-regen-scope" className="sb-select" value={scope} onChange={(event) => setScope(event.target.value as RegenerationScope)}>
              {Object.entries(scopeLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          {scope !== 'bible-slice' && <div className="sb-field">
            <label htmlFor="sb-regen-target">目标标识</label>
            <input id="sb-regen-target" className="sb-input" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="填写项目中的章节、节点或素材标识" />
          </div>}
        </div>
        <div className="sb-actions"><Button type="button" tone="secondary" size="sm" disabled={!targetRef || busy || regenBusy || (scope === 'bible-slice' && summaryChanged)} onClick={() => void requestRegen().catch(e => setEditError(e instanceof Error ? e.message : '保存失败。'))}>{scope === 'bible-slice' ? '添加重写请求' : '记录待修改项'}</Button></div>

        {regenerationRequests.length > 0 ? (
          <div className="sb-grid">
            {regenerationRequests.map((req) => (
              <Surface key={req.id} className="sb-card" material="glass-thin" tone="card">
                <div className="sb-chip-row">
                  <StatusBadge tone={req.status === 'executed' ? 'success' : req.status === 'failed' ? 'warning' : req.status === 'deferred' ? 'neutral' : 'info'}>{req.status === 'queued' && req.scope !== 'bible-slice' ? statusLabels.deferred : statusLabels[req.status]}</StatusBadge>
                  <StatusBadge tone="neutral">{scopeLabels[req.scope]}</StatusBadge>
                </div>
                <p className="sb-muted">{req.scope === 'bible-slice' ? '故事版本 ' + req.baseVersion + ' · ' + req.feedbackPatchRefs.length + ' 条偏好' : req.targetRef}</p>
                {req.resolutionNote ? <p className="sb-muted">{req.resolutionNote}</p> : null}
                {req.status === 'queued' && req.scope === 'bible-slice' && (
                  req.baseVersion !== record.truthPackage.version || req.targetRef !== record.truthPackage.bible?.ref
                    ? <p className="sb-muted">设定已变化，请根据当前版本重新添加请求。</p>
                    : <div className="sb-actions">
                        {summaryChanged && <span>请先保存正在编辑的概述。</span>}
                        <Button type="button" tone="primary" size="sm" disabled={busy || regenBusy || summaryChanged} onClick={() => void executeRegen(req)}>重写并替换概述</Button>
                      </div>
                )}
              </Surface>
            ))}
          </div>
        ) : null}
      </Surface>

      <Surface className="sb-section" material="glass-regular" tone="panel">
        <details>
          <summary>检查故事内容和引用 · {diagnostics.ok ? '未发现问题' : findings.length + ' 项待处理'}</summary>
          {findings.map((finding, index) => <p key={index} className="sb-finding">{finding.message} <code>{finding.code}</code></p>)}
          {diagnostics.provenanceAudit && (
            <p className="sb-muted">
              有来源记录 {diagnostics.provenanceAudit.refsWithEvidence} · 已改编 {diagnostics.provenanceAudit.refsWithDerivation} · 与原文有差异 {diagnostics.provenanceAudit.refsWithDivergence} · 缺少来源 {diagnostics.provenanceAudit.unbackedRefs.length}
            </p>
          )}
        </details>
      </Surface>
    </>
  );
}
