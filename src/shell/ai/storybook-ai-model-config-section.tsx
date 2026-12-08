import { Button } from '@nimiplatform/kit/ui';
import { useStorybookShell } from '../app-shell/use-storybook-shell.js';

function sourceLabel(source: string | undefined): string {
  switch (source) {
    case 'local':
      return '本地 Runtime';
    case 'local-service':
      return '本地服务';
    case 'cloud':
      return '云端路由';
    default:
      return '尚未配置';
  }
}

// @nimi-authority: rule.storybook.runtime-ai.r003
export function StorybookAiModelConfigSection() {
  const { shell, snapshot, mainSlot } = useStorybookShell();
  const connected = snapshot.runtime.status === 'connected';
  const configured = Boolean(mainSlot && mainSlot.source !== 'unset');

  return (
    <section id="storybook-ai-model-config" className="sb-ai-model-config" tabIndex={-1}>
      <div className="sb-ai-slot-card">
        <div className="sb-ai-slot-card__head">
          <div>
            <h3>AI 模型（叙事文本生成）</h3>
            <p>用于故事改编、分支章节编排和角色即兴对话。模型由 Nimi Runtime 统一托管。</p>
          </div>
          <nimi-model-pill slot-id="main" />
        </div>
        <div className="sb-ai-slot-card__meta">
          <span>当前路由：{sourceLabel(mainSlot?.source)}</span>
          {mainSlot?.modelName && <span>模型：{mainSlot.modelName}</span>}
          {!configured && <span>尚未为此槽位选择可用模型</span>}
        </div>
        <div className="sb-ai-slot-card__actions">
          <Button
            tone="secondary"
            size="sm"
            disabled={!connected || !shell}
            onClick={() => shell?.openModelDrawer('main')}
          >
            {configured ? '切换模型' : '选择模型'}
          </Button>
        </div>
      </div>
    </section>
  );
}
