import { useCallback, useEffect, useMemo, useState } from 'react';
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

import { initializeStorybookStore, isStorybookStoreReady } from '../store/native-repository.js';
import { createStorybookFileBackend } from '../../shell/infra/storybook-file-storage.js';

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
export function StorybookApp() {
  const [contentReady, setContentReady] = useState(false);
  const [contentError, setContentError] = useState('');
  const { snapshot } = useStorybookShell();
  const scope = snapshot.runtime.status === 'connected' ? snapshot.runtime.scope : undefined;
  const storage = useMemo(() => scope ? createStorybookFileBackend() : undefined, [scope]);
  const openContent = useCallback(() => {
    if (!storage || !scope) return;
    setContentError('');
    void initializeStorybookStore(storage).then(() => {
      if (!scope.signal.aborted) setContentReady(true);
    }).catch(error => {
      if (!scope.signal.aborted) setContentError(error instanceof Error ? error.message : '未能打开内容库。');
    });
  }, [storage, scope]);
  useEffect(openContent, [openContent]);
  useEffect(() => {
    const preserveResult = (event: BeforeUnloadEvent) => { if (hasPendingExperienceWork() || hasPendingEditorWork()) event.preventDefault(); };
    window.addEventListener('beforeunload', preserveResult);
    return () => window.removeEventListener('beforeunload', preserveResult);
  }, []);
  const [surface, setSurface] = useState<Surface>('play');
  const [playView, setPlayView] = useState<PlayView>({ screen: 'library', filter: 'all' });
  const [studioView, setStudioView] = useState<StudioView>({ screen: 'projects' });
  const [navigationError, setNavigationError] = useState('');
  function navigate(action: () => void) { void flushStorybookEditors().then(() => { setNavigationError(''); action(); }).catch(() => setNavigationError('修改尚未保存，已留在当前页面。请重试保存或先导出。')); }
  const reading = surface === 'play' && (playView.screen === 'run' || playView.screen === 'experience-run');
  function library(filter: 'all' | 'continue') {
    navigate(() => { setSurface('play'); setPlayView({ screen: 'library', filter }); });
  }
  if (!contentReady || !isStorybookStoreReady()) return <div className="sb-page sb-content-loading"><img src={storybookLogo} width={64} height={64} alt="Storybook" /><p>{contentError || (scope ? '正在打开书架…' : '连接 Nimi 后打开你的故事库。')}</p>{contentError && scope && <button className="sb-primary" onClick={openContent}>重新打开</button>}</div>;
  return (
    <div className={`sb-app${reading ? ' sb-app--reading' : ''}`} data-testid="storybook-app">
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
              onClick={() => navigate(() => {
                setSurface('studio');
              })}
            >
              <Feather size={19} />
              创作间<span className="sb-nav-note">Studio</span>
            </button>
          </nav>
        </aside>
      )}
      <main className="sb-main">
        {contentError && scope && (
          <div className="sb-notice" role="alert">
            <p>书架未能重新连接，当前编辑内容已保留。重新连接后再保存。</p>
            <p>{contentError}</p>
            <button type="button" className="sb-quiet-button" onClick={openContent}>重新打开书架</button>
          </div>
        )}
        {navigationError && <p className="sb-notice" role="alert">{navigationError}</p>}
        {!scope && <p className="sb-notice" role="status">可继续阅读已打开的内容。保存或继续对话前，请在 Nimi Center 重新连接。</p>}
        {surface === 'play' ? (
          playView.screen === 'library' ? (
            <PlayHome
              filter={playView.filter}
              onOpenDocument={(documentId) => setPlayView({ screen: 'experience-setup', documentId })}
              onExperienceRun={(runId) => setPlayView({ screen: 'experience-run', runId })}
              onStartRun={(runId) => setPlayView({ screen: 'run', runId })}
            />
          ) : playView.screen === 'experience-setup' ? (
            <ExperienceSetup key={playView.documentId} documentId={playView.documentId} onBack={() => library('all')} onStart={(runId) => setPlayView({ screen: 'experience-run', runId })} onCreate={(initial) => { setSurface('studio'); setStudioView({ screen: 'work', documentId: mintId('document'), initial }); }} />
          ) : playView.screen === 'experience-run' ? (
            <ExperiencePlay key={playView.runId} runId={playView.runId} onBack={() => library('all')} onFork={(runId) => setPlayView({ screen: 'experience-run', runId })} />
          ) : (
            <PlayRun
              key={playView.runId}
              runId={playView.runId}
              onExit={() => library('all')}
              onOpenRun={(runId) => setPlayView({ screen: 'run', runId })}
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
