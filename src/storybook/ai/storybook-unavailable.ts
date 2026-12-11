// Typed unavailable/failure states for the Storybook AI boundary. When no usable
// AI execution surface exists (runtime not ready, no NimiAIConfig binding, auth
// missing, or a typed runtime contract failure), Storybook returns one of these
// instead of fabricating output. Missing generation is never success.

export type StorybookAIUnavailableReason =
  | 'runtime-not-ready'
  | 'ai-binding-missing'
  | 'input-invalid'
  | 'auth-context-missing'
  | 'principal-unauthorized'
  | 'sdk-method-unavailable'
  | 'capability-unavailable'
  | 'runtime-call-failed';

export type StorybookAIUnavailable = {
  ok: false;
  capability: string;
  reason: StorybookAIUnavailableReason;
  message: string;
  actionHint: string;
  technicalDetail?: string;
};

export function aiUnavailableTitle(reason: StorybookAIUnavailableReason): string {
  switch (reason) {
    case 'runtime-not-ready': return '与主电脑的连接已断开';
    case 'ai-binding-missing': return '请选择文字模型';
    case 'input-invalid': return '请检查输入内容';
    case 'auth-context-missing': return '需要登录';
    case 'principal-unauthorized': return '请重新登录';
    case 'sdk-method-unavailable': return '当前版本不支持这项操作';
    case 'capability-unavailable': return '当前能力不可用';
    case 'runtime-call-failed': return '这次生成没有完成';
  }
}

function actionHintForReason(reason: StorybookAIUnavailableReason): string {
  switch (reason) {
    case 'runtime-not-ready':
      return '点侧边的 Nimi 按钮重新连接，再试一次。';
    case 'ai-binding-missing':
      return '点侧边的 Nimi 按钮选择文字模型，然后重试。';
    case 'input-invalid':
      return '请补全故事背景或对话内容。';
    case 'auth-context-missing':
      return '请用侧边的 Nimi 按钮登录，或选择可用的本地模型。';
    case 'principal-unauthorized':
      return '登录后再打开这本书。';
    case 'sdk-method-unavailable':
      return '请检查 Storybook 和 Nimi Home 是否有可用更新。';
    case 'capability-unavailable':
      return '请检查所选模型是否支持这项操作。';
    case 'runtime-call-failed':
      return '请重试。如果再次失败，请用侧边的 Nimi 按钮检查连接和文字模型。';
  }
}

export function storybookAIUnavailable(
  capability: string,
  reason: StorybookAIUnavailableReason,
  message: string,
  technicalDetail?: string,
): StorybookAIUnavailable {
  return {
    ok: false,
    capability,
    reason,
    message,
    actionHint: actionHintForReason(reason),
    ...(technicalDetail ? { technicalDetail } : {}),
  };
}
