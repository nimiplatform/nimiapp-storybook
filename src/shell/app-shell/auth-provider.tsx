import { Button } from '@nimiplatform/kit/ui';
import { useStorybookShell } from './use-storybook-shell.js';

// @nimi-authority: rule.storybook.ia.r006
export function SessionSettings() {
  const { shell, snapshot } = useStorybookShell();
  const connected = snapshot.runtime.status === 'connected';
  const session = shell?.session ?? null;

  return (
    <section className={`sb-session-card${connected ? ' is-connected' : ''}`}>
      <span className={`sb-connection-dot${connected ? ' is-connected' : ''}`} />
      <div className="sb-session-card__body">
        <strong>{connected ? '已连接 Nimi' : '未连接 Nimi'}</strong>
        <p>
          {connected
            ? '故事保存在主 Runtime；AI 使用你在此 App 下的模型槽位配置。'
            : '已打开的内容可以继续阅读。保存和 AI 需要重新连接。'}
        </p>
        {snapshot.issue && <p role="alert">{snapshot.issue.message}</p>}
        {session?.account.kind === 'app-session' && (
          <p>退出账号会清除本页尚未保存的编辑和生成结果，请先保存。</p>
        )}
        <div className="sb-session-card__actions">
          <nimi-status-pill variant="pill" align="start" />
          {!connected && session && (
            <Button
              tone="secondary"
              size="sm"
              loading={snapshot.runtime.status === 'connecting'}
              onClick={() => void session.connectRuntime()}
            >
              连接 Nimi
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
