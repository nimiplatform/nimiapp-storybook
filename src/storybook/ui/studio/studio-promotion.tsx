import { useMemo, useState } from 'react';
import { Surface, Button, StatusBadge, InlineAlert, nimiToast } from '@nimiplatform/kit/ui';
import {
  assessPromotionCandidateLocally,
  enforcePromotionPolicy,
  recordAcceptedPromotion,
  addRealmImport,
  makeRealmRef,
  parseRealmRef,
  createImportedRef,
  validateRealmImport,
  type PromotionCandidate,
  type PromotionEnum,
} from '../../engine/index.js';
import { listImportedPackages, listRuns, getRun, saveRun, type StoredProjectRecord } from '../../store/storybook-store.js';

// Real promotion review (wave-11) + Realm structural reference (wave-6). Candidates
// are NOT hardcoded — they are the run-emerged candidates persisted by Play turns /
// 👎 feedback, found by linking this project's prepared packages to their runs.
// Resolving writes app-internal feedback to project memory and marks the candidate
// resolved on its run. Realm imports persist onto the truth package.

function nowIso(): string {
  return new Date().toISOString();
}

function describeCandidate(candidate: PromotionCandidate): string {
  const change = candidate.proposedChange as { playerSteer?: string; guardedOutput?: string; feedback?: string; nodeId?: string };
  if (change.feedback === 'negative') return `玩家在节点 ${change.nodeId ?? '?'} 给出负反馈（需修正）`;
  if (change.playerSteer) return `玩家引导：「${change.playerSteer}」→ 角色回复：「${(change.guardedOutput ?? '').slice(0, 60)}」`;
  return `候选 ${candidate.id}`;
}

type PendingEntry = { runId: string; candidate: PromotionCandidate };

export function StudioPromotion({ record, onUpdate }: { record: StoredProjectRecord; onUpdate: (change: (current: StoredProjectRecord) => StoredProjectRecord) => Promise<void> }) {
  const [refreshKey, setRefreshKey] = useState(0);

  const [realmInput, setRealmInput] = useState('');
  const [realmRelease, setRealmRelease] = useState('');
  const [realmError, setRealmError] = useState<string | null>(null);

  // Real, run-emerged candidates for THIS project (linked via sourceProjectId).
  const pending = useMemo<PendingEntry[]>(() => {
    const projectPackageIds = new Set(
      listImportedPackages().filter((p) => p.sourceProjectId === record.project.id).map((p) => p.package.manifest.packageId),
    );
    const runs = listRuns().filter((r) => projectPackageIds.has(r.packageId));
    return runs.flatMap((r) =>
      (r.promotionCandidates ?? [])
        .filter((c) => !(r.resolvedCandidateIds ?? []).includes(c.id))
        .map((c) => ({ runId: r.run.id, candidate: c })),
    );
  }, [record.project.id, refreshKey]);

  async function resolve(entry: PendingEntry, proposed: PromotionEnum) {
    const assessment = assessPromotionCandidateLocally(entry.candidate);
    const decided = enforcePromotionPolicy({ candidate: entry.candidate, assessment, proposedDecision: proposed, now: nowIso() });
    if (!decided.ok) { nimiToast.danger(`${decided.code}: ${decided.message}`); return; }
    // record the decision ref in project memory; auto_accept additionally materializes a feedback patch
    await onUpdate(current => {
      const wired = recordAcceptedPromotion(current.memory, { decision: decided.value.decision, candidate: entry.candidate, note: describeCandidate(entry.candidate), now: nowIso() }, current.truthPackage);
      if (!wired.ok) throw new Error(`${wired.code}: ${wired.message}`);
      return { ...current, memory: wired.value };
    });
    if (proposed === 'needs_review') {
      nimiToast.info('已记录，仍可在待复核列表中处理。');
      return;
    }
    const run = getRun(entry.runId);
    if (run) await saveRun({ ...run, resolvedCandidateIds: [...(run.resolvedCandidateIds ?? []), entry.candidate.id] });
    setRefreshKey((k) => k + 1);
    nimiToast.success(proposed === 'auto_accept' && entry.candidate.mutationType === 'add-feedback'
      ? '已加入创作记忆。下次生成时会参考这条偏好。'
      : '已记录本次决定。');
  }

  async function importRealmRef() {
    setRealmError(null);
    const parts = realmInput.split('/').map(part => part.trim());
    const parsed = parts.length === 3 && !realmInput.includes(':') ? parseRealmRef('realm:' + parts.join(':')) : null;
    if (!parsed) { setRealmError('请按“命名空间/对象类型/标识”填写现有的 Realm 引用。'); return; }
    const imported = createImportedRef({
      realmRef: makeRealmRef(parsed.namespace, parsed.kind, parsed.localId),
      realmObjectKind: parsed.kind,
      realmRelease: realmRelease.trim(),
    });
    if (!imported.ok) { setRealmError(`${imported.code}: ${imported.message}`); return; }
    // persist onto the truth package so it participates in projection/diagnostics
    await onUpdate(current => ({ ...current, truthPackage: addRealmImport(current.truthPackage, imported.value, nowIso()) }));
    nimiToast.success(`已保存引用 ${imported.value.realmRef} @ ${imported.value.realmRelease}`);
  }

  const realmImports = record.truthPackage.realmImports;

  return (
    <>
      <Surface className="sb-section" material="glass-regular" tone="panel">
        <div className="sb-section__head">
          <div>
            <h2>回顾读者反馈</h2>
            <p>从对话和读者反馈中挑选希望保留的偏好。加入创作记忆后，生成故事时会参考这些偏好。</p>
          </div>
          <StatusBadge tone={pending.length > 0 ? 'info' : 'neutral'}>{pending.length} 条待复核</StatusBadge>
        </div>
        {pending.length === 0 ? (
          <p className="sb-muted">暂无待复核的反馈。在书架上打开这个项目发布的故事，试着和角色交谈或标记不满意的段落。</p>
        ) : (
          <div className="sb-grid">
            {pending.map((entry) => {
              const assessment = assessPromotionCandidateLocally(entry.candidate);
              return (
                <Surface key={entry.candidate.id} className="sb-card" material="glass-thin" tone="card">
                  <div className="sb-chip-row">
                    <StatusBadge tone="neutral">{entry.candidate.mutationType === 'add-feedback' ? '读者偏好' : '故事修改建议'}</StatusBadge>
                    {assessment.recommendedOutcome !== 'auto_accept' && (
                      <StatusBadge tone="warning">需人工复核，无法直接加入创作记忆</StatusBadge>
                    )}
                  </div>
                  <p>{describeCandidate(entry.candidate)}</p>
                  <div className="sb-actions">
                    <Button type="button" tone="primary" size="sm" disabled={assessment.recommendedOutcome !== 'auto_accept'} onClick={() => void resolve(entry, 'auto_accept').catch(e => nimiToast.danger(e instanceof Error ? e.message : "保存失败。"))}>{entry.candidate.mutationType === 'add-feedback' ? '加入创作记忆' : '接受建议'}</Button>
                    <Button type="button" tone="secondary" size="sm" onClick={() => void resolve(entry, 'needs_review').catch(e => nimiToast.danger(e instanceof Error ? e.message : "保存失败。"))}>留待复核</Button>
                    <Button type="button" tone="secondary" size="sm" onClick={() => void resolve(entry, 'session_only').catch(e => nimiToast.danger(e instanceof Error ? e.message : "保存失败。"))}>仅本次运行</Button>
                    <Button type="button" tone="secondary" size="sm" onClick={() => void resolve(entry, 'reject').catch(e => nimiToast.danger(e instanceof Error ? e.message : "保存失败。"))}>拒绝</Button>
                  </div>
                </Surface>
              );
            })}
          </div>
        )}
        <p className="sb-muted">创作记忆中有 {record.memory.feedbackPatches.filter(p => p.kind === 'preference').length} 条偏好。</p>
      </Surface>

      <Surface className="sb-section" material="glass-regular" tone="panel">
        <div className="sb-section__head">
          <div>
            <h2>Realm 引用</h2>
            <p>将引用和版本保存在项目中。这里仅检查格式，不会在线核对或修改 Realm 中的原始内容。</p>
          </div>
          <StatusBadge tone="neutral">{realmImports.length} 条引用</StatusBadge>
        </div>
        <div className="sb-form">
          <div className="sb-field">
            <label htmlFor="sb-realm-ref">引用（命名空间/对象类型/标识）</label>
            <input id="sb-realm-ref" className="sb-input" placeholder="例如 foggy/world-rule/curfew" value={realmInput} onChange={(event) => setRealmInput(event.target.value)} />
          </div>
          <div className="sb-field">
            <label htmlFor="sb-realm-release">版本</label>
            <input id="sb-realm-release" className="sb-input" value={realmRelease} onChange={(event) => setRealmRelease(event.target.value)} />
          </div>
        </div>
        <div className="sb-actions">
          <Button type="button" tone="secondary" size="sm" disabled={!realmInput.trim() || !realmRelease.trim()} onClick={() => void importRealmRef().catch(e => setRealmError(e instanceof Error ? e.message : '保存失败。'))}>保存引用</Button>
        </div>
        {realmImports.length > 0 ? (
          <div className="sb-grid">
            {realmImports.map((imp) => {
              const findings = validateRealmImport(imp);
              return (
                <Surface key={imp.id} className="sb-card" material="glass-thin" tone="card">
                  <div className="sb-chip-row">
                    <StatusBadge tone="info">{imp.state}</StatusBadge>
                    <StatusBadge tone="neutral">{imp.realmObjectKind}</StatusBadge>
                    <StatusBadge tone={findings.length === 0 ? 'success' : 'warning'}>{findings.length === 0 ? '格式正确' : `${findings.length} 项`}</StatusBadge>
                  </div>
                  <p className="sb-muted">{imp.realmRef} @ {imp.realmRelease}</p>
                </Surface>
              );
            })}
          </div>
        ) : null}
        {realmError ? <InlineAlert tone="warning"><div className="runtime-alert-copy"><strong>无法保存引用</strong><span>{realmError}</span></div></InlineAlert> : null}
      </Surface>
    </>
  );
}
