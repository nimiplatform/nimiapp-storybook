import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useStorybookShell } from '../../shell/app-shell/use-storybook-shell.js';
import './protocol/protocol.css';
import { Compass, Feather, Footprints } from 'lucide-react';
import { PlayHome } from './play/play-home.js';
import { PlayRun } from './play/play-run.js';
import { StudioHome } from './studio/studio-home.js';
import { StudioIntake } from './studio/studio-intake.js';
import { StudioProject } from './studio/studio-project.js';

import { ExperienceSetup } from './protocol/experience-setup.js';
import { ExperiencePlay } from './protocol/experience-play.js';
import { WorkEditor } from './protocol/work-editor.js';
import type { StorybookWork } from '../engine/protocol/types.js';
import { mintId } from '../engine/ids.js';
import { flushStorybookEditors } from './use-editor-session.js';
import { hasPendingExperienceWork } from '../ai/storybook-experience.js';
import { hasPendingEditorWork } from '../store/editor-session.js';
import {
  adoptGuestTrialRunIntoPersonalStore,
  guestTrialSession,
  resetGuestTrialSession,
} from '../store/guest-trial-session.js';
import {
  getImportedPackage,
  listRuns,
  saveImportedPackage,
  saveRun,
} from '../store/storybook-store.js';
import {
  captureStorybookWriteScope,
  initializeStorybookStore,
  isStorybookStoreReady,
} from '../store/native-repository.js';
import { createStorybookFileBackend } from '../../shell/infra/storybook-file-storage.js';
import { requestStorybookRuntime } from '../../shell/infra/storybook-nimi-client.js';
import { titleOf } from './shared.js';

const storybookLogo = new URL('../../../assets/app-logo.png', import.meta.url).href;

type Surface = 'play' | 'studio';
type PlayView =
  | { screen: 'library'; filter: 'all' | 'continue' }
  | { screen: 'run'; runId: string }
  | { screen: 'experience-setup'; documentId: string }
  | { screen: 'experience-run'; runId: string };
type StudioView =
  | { screen: 'projects' }
  | { screen: 'intake' }
  | { screen: 'project'; projectId: string }
  | { screen: 'work'; documentId: string; initial?: StorybookWork };

// @nimi-authority: rule.storybook.ia.r001
export function StorybookApp({ mode = 'personal' }: { mode?: 'guest' | 'personal' }) {
  const isGuest = mode === 'guest';
  const [contentReady, setContentReady] = useState(false);
  const [contentError, setContentError] = useState('');
  const [adoptingTrial, setAdoptingTrial] = useState(false);
  const [trialHandoffError, setTrialHandoffError] = useState('');
  const { snapshot } = useStorybookShell();
  const scope = snapshot.runtime.status === 'connected' ? snapshot.runtime.scope : undefined;
  const storage = useMemo(
    () => (!isGuest && scope ? createStorybookFileBackend() : undefined),
    [isGuest, scope],
  );
  const openContent = useCallback(() => {
    if (isGuest || !storage || !scope) return;
    setContentError('');
    void initializeStorybookStore(storage).then(() => {
      if (!scope.signal.aborted) setContentReady(true);
    }).catch(error => {
      if (!scope.signal.aborted) setContentError(error instanceof Error ? error.message : '未能打开内容库。');
    });
  }, [isGuest, storage, scope]);
  useEffect(openContent, [openContent]);
  useEffect(() => {
    if (isGuest) return;
    const preserveResult = (event: BeforeUnloadEvent) => { if (hasPendingExperienceWork() || hasPendingEditorWork()) event.preventDefault(); };
    window.addEventListener('beforeunload', preserveResult);
    return () => window.removeEventListener('beforeunload', preserveResult);
  }, [isGuest]);
  const pendingTrial = useSyncExternalStore(
    guestTrialSession.subscribe,
    () => (isGuest ? null : guestTrialSession.getActiveRun()),
    () => null,
  );
  const [surface, setSurface] = useState<Surface>('play');
  const [playView, setPlayView] = useState<PlayView>({ screen: 'library', filter: 'all' });
  const [studioView, setStudioView] = useState<StudioView>({ screen: 'projects' });
  const [navigationError, setNavigationError] = useState('');
  function navigate(action: () => void) {
    if (isGuest) {
      setNavigationError('');
      action();
      return;
    }
    void flushStorybookEditors().then(() => { setNavigationError(''); action(); }).catch(() => setNavigationError('修改尚未保存，已留在当前页面。请重试保存或先导出。'));
  }
  const reading = surface === 'play' && (playView.screen === 'run' || playView.screen === 'experience-run');
  function library(filter: 'all' | 'continue') {
    navigate(() => { setSurface('play'); setPlayView({ screen: 'library', filter }); });
  }
  async function openStudio() {
    if (isGuest) {
      const gate = await requestStorybookRuntime({ feature: '创作间 Studio', action: 'storage' });
      if (!gate.ok) {
        if (!gate.prompted) setNavigationError('连接 Nimi 后即可进入创作间并保存个人作品。');
        return;
      }
      return;
    }
    navigate(() => {
      setSurface('studio');
    });
  }
  async function adoptPendingTrial() {
    if (!pendingTrial || adoptingTrial) return;
    setAdoptingTrial(true);
    setTrialHandoffError('');
    try {
      const gate = await requestStorybookRuntime({ feature: '另存试读足迹到个人书架', action: 'storage' });
      if (!gate.ok) {
        if (!gate.prompted) setTrialHandoffError('请先连接 Nimi，再将试读另存到个人书架。');
        return;
      }
      const assertCurrent = captureStorybookWriteScope();
      assertCurrent();
      const adopted = await adoptGuestTrialRunIntoPersonalStore(pendingTrial, {
        getImportedPackage,
        saveImportedPackage,
        listRuns,
        saveRun,
        getBook: (id) => guestTrialSession.getBook(id),
      });
      assertCurrent();
      resetGuestTrialSession();
      setSurface('play');
      setPlayView({ screen: 'run', runId: adopted.run.run.id });
    } catch (error) {
      setTrialHandoffError(error instanceof Error ? error.message : '试读足迹未能保存，请重试。');
    } finally {
      setAdoptingTrial(false);
    }
  }
  if (!isGuest && (!contentReady || !isStorybookStoreReady())) {
    return (
      <div className="sb-page sb-content-loading">
        <img src={storybookLogo} width={64} height={64} alt="Storybook" />
        <p>{contentError || (scope ? '正在打开书架…' : '正在连接你的故事库…')}</p>
        {contentError && scope && <button className="sb-primary" onClick={openContent}>重新打开</button>}
      </div>
    );
  }
  const pendingTrialBook = pendingTrial ? guestTrialSession.getBook(pendingTrial.packageId) : null;
  const pendingTrialNode = pendingTrial && pendingTrialBook
    ? pendingTrialBook.package.playableChapters
      .flatMap((chapter) => chapter.nodes)
      .find((node) => node.id === pendingTrial.run.currentNodeId)
    : null;
  return (
    <div className={`sb-app${reading ? ' sb-app--reading' : ''}`} data-testid="storybook-app" data-mode={mode}>
      {!reading && (
        <aside className="sb-sidebar">
          <button className="sb-brand" onClick={() => library('all')} aria-label="Storybook 书架">
            <img className="sb-brand-logo" src={storybookLogo} width={27} height={27} alt="" />
            <span>
              storybook<span className="sb-brand-dot">.</span>
            </span>
          </button>
          <div className="sb-sidebar-label">书架与创作</div>
          <nav className="sb-nav" aria-label="主导航">
            <button
              className={
                surface === 'play' && playView.screen === 'library' && playView.filter === 'all'
                  ? 'is-active'
                  : ''
              }
              data-testid="surface-play"
              onClick={() => library('all')}
            >
              <Compass size={19} />
              发现故事
            </button>
            <button
              className={
                surface === 'play' &&
                playView.screen === 'library' &&
                playView.filter === 'continue'
                  ? 'is-active'
                  : ''
              }
              onClick={() => library('continue')}
            >
              <Footprints size={19} />
              我的足迹
            </button>
            <div className="sb-nav-divider" />
            <button
              className={surface === 'studio' ? 'is-active' : ''}
              data-testid="surface-studio"
              onClick={() => { void openStudio(); }}
            >
              <Feather size={19} />
              创作间<span className="sb-nav-note">Studio</span>
            </button>
          </nav>
        </aside>
      )}
      <main className="sb-main">
        {!isGuest && contentError && scope && (
          <div className="sb-notice" role="alert">
            <p>书架未能重新连接，当前编辑内容已保留。重新连接后再保存。</p>
            <p>{contentError}</p>
            <button type="button" className="sb-quiet-button" onClick={openContent}>重新打开书架</button>
          </div>
        )}
        {!isGuest && pendingTrial && pendingTrialBook && (
          <div className="sb-notice sb-trial-handoff" role="region" aria-label="试读进度交接" data-testid="trial-handoff-banner">
            <p>
              你刚才试读了《{titleOf(pendingTrialBook)}》
              {pendingTrialNode?.title ? `（当前在「${pendingTrialNode.title}」）` : ''}
              。可继续个人书架，或将这段试读另存为新足迹（不会覆盖原有存档）。
            </p>
            <div className="sb-trial-handoff-actions">
              <button
                type="button"
                className="sb-primary"
                disabled={adoptingTrial}
                onClick={() => { void adoptPendingTrial(); }}
                data-testid="trial-handoff-keep"
              >
                {adoptingTrial ? '正在保存试读…' : '另存试读为新足迹并继续'}
              </button>
              <button
                type="button"
                className="sb-quiet-button"
                disabled={adoptingTrial}
                onClick={() => {
                  setTrialHandoffError('');
                  resetGuestTrialSession();
                }}
                data-testid="trial-handoff-personal"
              >
                继续个人书架
              </button>
            </div>
            {trialHandoffError && <p role="alert">{trialHandoffError}</p>}
          </div>
        )}
        {navigationError && <p className="sb-notice" role="alert">{navigationError}</p>}
        {surface === 'play' || isGuest ? (
          playView.screen === 'library' ? (
            <PlayHome
              mode={mode}
              filter={playView.filter}
              onOpenDocument={(documentId) => setPlayView({ screen: 'experience-setup', documentId })}
              onExperienceRun={(runId) => setPlayView({ screen: 'experience-run', runId })}
              onStartRun={(runId) => setPlayView({ screen: 'run', runId })}
            />
          ) : playView.screen === 'experience-setup' && !isGuest ? (
            <ExperienceSetup key={playView.documentId} documentId={playView.documentId} onBack={() => library('all')} onStart={(runId) => setPlayView({ screen: 'experience-run', runId })} onCreate={(initial) => { setSurface('studio'); setStudioView({ screen: 'work', documentId: mintId('document'), initial }); }} />
          ) : playView.screen === 'experience-run' && !isGuest ? (
            <ExperiencePlay key={playView.runId} runId={playView.runId} onBack={() => library('all')} onFork={(runId) => setPlayView({ screen: 'experience-run', runId })} />
          ) : playView.screen === 'run' ? (
            <PlayRun
              key={playView.runId}
              mode={mode}
              runId={playView.runId}
              onExit={() => library('all')}
              onOpenRun={(runId) => setPlayView({ screen: 'run', runId })}
            />
          ) : (
            <PlayHome
              mode={mode}
              filter="all"
              onOpenDocument={(documentId) => setPlayView({ screen: 'experience-setup', documentId })}
              onExperienceRun={(runId) => setPlayView({ screen: 'experience-run', runId })}
              onStartRun={(runId) => setPlayView({ screen: 'run', runId })}
            />
          )
        ) : studioView.screen === 'projects' ? (
          <StudioHome
            onNewProject={() => setStudioView({ screen: 'intake' })}
            onNewExperience={() => setStudioView({ screen: 'work', documentId: mintId('document') })}
            onEditExperience={(documentId) => setStudioView({ screen: 'work', documentId })}
            onResumeDraft={(documentId) => setStudioView({ screen: 'work', documentId })}
            onOpenProject={(projectId) => setStudioView({ screen: 'project', projectId })}
          />
        ) : studioView.screen === 'intake' ? (
          <StudioIntake
            onCreated={(projectId) => setStudioView({ screen: 'project', projectId })}
            onCancel={() => setStudioView({ screen: 'projects' })}
          />
        ) : studioView.screen === 'work' ? (
          <WorkEditor key={studioView.documentId} documentId={studioView.documentId} initial={studioView.initial} onBack={() => setStudioView({ screen: 'projects' })} onPublished={(documentId) => { setSurface('play'); setStudioView({ screen: 'projects' }); setPlayView({ screen: 'experience-setup', documentId }); }} />
        ) : (
          <StudioProject
            key={studioView.projectId}
            projectId={studioView.projectId}
            onBack={() => setStudioView({ screen: 'projects' })}
            onPlay={(runId) => {
              setSurface('play');
              setPlayView({ screen: 'run', runId });
            }}
          />
        )}
      </main>
    </div>
  );
}
