import type { NimiPortableAppAIConfig, NimiPortableAppAIConfigIntent } from '@nimiplatform/sdk/ai';
import { runtimeAIConfigStructToJson } from '@nimiplatform/sdk/ai';
import type { NimiLocalAppTextTurnSpecInput } from '@nimiplatform/sdk/app';
import type { StorybookRuntimePlatformClient } from '../../shell/auth/runtime-platform.js';
import {
  STORYBOOK_MAIN_AI_SLOT_ID,
  STORYBOOK_TEXT_GENERATE_CAPABILITY_ID,
} from '../../shell/ai/storybook-ai-requirements.ts';
import { loadStorybookAIConfig, versionStorybookAIConfig } from './storybook-ai-config-store.ts';
import {
  storybookAIUnavailable,
  type StorybookAIUnavailable,
  type StorybookAIUnavailableReason,
} from './storybook-unavailable.ts';

const MAX_MESSAGES = 8;
const MAX_MESSAGE_BYTES = 32 * 1024;
const MAX_PROMPT_BYTES = 64 * 1024;
const MAX_TOKENS = 4096;

const REGISTERED_TEXT_SURFACES = new Set([
  'nimi.storybook.studio.bible',
  'nimi.storybook.play.scene',
  'nimi.storybook.play.choices',
  'nimi.storybook.studio.foundation',
  'nimi.storybook.studio.chapter',
  'nimi.storybook.play.experience',
]);

export type StorybookTextRoute = 'local' | 'cloud' | 'external';

export type StorybookTextResult =
  | {
      ok: true;
      capability: 'text.generate';
      text: string;
      finishReason: string;
      route: StorybookTextRoute;
      configHash: string;
      traceId: string;
    }
  | StorybookAIUnavailable;

export type StorybookImageResult = StorybookAIUnavailable;

type ResolvedTextIntent = {
  readonly intent: NimiPortableAppAIConfigIntent;
  readonly route: StorybookTextRoute;
  readonly configHash: string;
  readonly temperature?: number;
  readonly topP?: number;
  readonly maxTokens?: number;
};

function missingTextBinding() {
  return storybookAIUnavailable('text.generate', 'ai-binding-missing', userMessageForRuntimeFailure('ai-binding-missing'));
}

function resolveStorybookTextIntent(
  config: NimiPortableAppAIConfig,
): ResolvedTextIntent | StorybookAIUnavailable {
  const intent = config.capabilities.find(
    (entry) => entry.capabilityContract === STORYBOOK_TEXT_GENERATE_CAPABILITY_ID,
  );
  if (
    !intent
    || (intent.route.oneofKind !== 'local'
      && intent.route.oneofKind !== 'cloud'
      && intent.route.oneofKind !== 'external')
  ) {
    return missingTextBinding();
  }
  const defaults = runtimeAIConfigStructToJson(intent.defaults);
  const temperature = optionalNumber(defaults.temperature, 0, 2, 'temperature');
  const topP = optionalNumber(defaults.topP, 0, 1, 'topP');
  const maxTokens = optionalInteger(defaults.maxTokens, 0, MAX_TOKENS, 'maxTokens');
  return {
    intent,
    route: intent.route.oneofKind,
    configHash: versionStorybookAIConfig(config),
    temperature,
    topP,
    maxTokens,
  };
}

export function buildStorybookTextInput(input: {
  readonly prompt?: string;
  readonly messages?: readonly { role: 'system' | 'user'; text: string }[];
  readonly directive?: string;
  readonly context?: string[];
  readonly temperature?: number;
  readonly topP?: number;
  readonly maxTokens?: number;
}): NimiLocalAppTextTurnSpecInput {
  if (input.messages && (input.prompt !== undefined || input.directive !== undefined || input.context !== undefined)) {
    throw inputError('Explicit messages cannot be mixed with prompt fields.');
  }
  const prompt = input.messages ? '' : exactText(input.prompt, 'Text generation prompt');
  const directive =
    input.directive === undefined ? '' : exactText(input.directive, 'Text generation directive');
  const messages = input.messages
    ? input.messages.map((message) => {
        if (!['system', 'user'].includes(message.role)) {
          throw inputError('Unsupported App Access message role.');
        }
        return { role: message.role, text: exactText(message.text, 'Experience message') };
      })
    : [
        ...(directive ? [{ role: 'system' as const, text: directive }] : []),
        ...(input.context ?? []).map((text) => ({
          role: 'user' as const,
          text: exactText(text, 'Story context'),
        })),
        { role: 'user' as const, text: prompt },
      ];
  if (messages.length === 0 || messages.length > MAX_MESSAGES) {
    throw inputError('Text candidate message count exceeds the App Access bound.');
  }
  let totalBytes = 0;
  for (const message of messages) {
    const bytes = utf8Bytes(message.text);
    if (bytes > MAX_MESSAGE_BYTES) {
      throw inputError('Text candidate message exceeds the 32 KiB App Access bound.');
    }
    totalBytes += utf8Bytes(message.role) + bytes;
  }
  if (totalBytes > MAX_PROMPT_BYTES) {
    throw inputError('Text candidate prompt exceeds the 64 KiB App Access bound.');
  }
  const temperature = optionalNumber(input.temperature, 0, 2, 'temperature');
  const topP = optionalNumber(input.topP, 0, 1, 'topP');
  const maxTokens = optionalInteger(input.maxTokens, 0, MAX_TOKENS, 'maxTokens');
  return {
    messages,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(topP !== undefined ? { topP } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  };
}

export async function invokeStorybookText(
  client: StorybookRuntimePlatformClient,
  input: {
    prompt?: string;
    messages?: readonly { role: 'system' | 'user'; text: string }[];
    directive?: string;
    surfaceId: string;
    maxTokens?: number;
    context?: string[];
    signal?: AbortSignal;
  },
): Promise<StorybookTextResult> {
  if (!REGISTERED_TEXT_SURFACES.has(input.surfaceId)) {
    return storybookAIUnavailable(
      'text.generate',
      'input-invalid',
      'This Storybook generation surface is not registered.',
    );
  }
  try {
    input.signal?.throwIfAborted();
    const snapshot = await loadStorybookAIConfig(client.aiConfig);
    if (!snapshot) return missingTextBinding();
    const resolved = resolveStorybookTextIntent(snapshot.config);
    if ('ok' in resolved) return resolved;
    input.signal?.throwIfAborted();
    const request = buildStorybookTextInput({
      prompt: input.prompt,
      messages: input.messages,
      directive: input.directive,
      context: input.context,
      temperature: resolved.temperature,
      topP: resolved.topP,
      maxTokens: input.maxTokens ?? resolved.maxTokens,
    });
    // @nimi-authority: rule.storybook.runtime-ai.r004
    // Full SYNC text preserves every authored system-message position.
    const result = await client.ai.scenario.execute(
      { type: 'text-generate', ...request },
      {
        selection: { slotId: STORYBOOK_MAIN_AI_SLOT_ID, expectedRevision: snapshot.revision },
        ...(input.signal ? { signal: input.signal } : {}),
      },
    );
    input.signal?.throwIfAborted();
    if (
      !('type' in result.output)
      || result.output.type !== 'text-generate'
      || result.output.items.some((item) => item.type === 'tool-call')
    ) {
      throw new Error('STORYBOOK_TEXT_OUTPUT_INVALID');
    }
    const output = result.output;
    // Storybook submits App history as labelled source data, not model-turn
    // continuation. Valid opaque items do not become displayed narrative text.
    const text = output.items
      .filter((item) => item.type === 'text')
      .map((item) => item.text)
      .join('');
    if (!text.trim() || output.finishReason !== 'stop') {
      return storybookAIUnavailable(
        'text.generate',
        'runtime-call-failed',
        output.finishReason === 'content-filter'
          ? 'AI 输出被过滤，请调整输入后重试。'
          : text.trim()
            ? 'AI 输出未完整结束，请重试或缩短原文。'
            : 'AI 没有返回内容，请重试。',
      );
    }
    return {
      ok: true,
      capability: 'text.generate',
      text,
      finishReason: output.finishReason,
      route: resolved.route,
      configHash: resolved.configHash,
      traceId: result.traceId,
    };
  } catch (error) {
    const reason = reasonFromSdkError(error);
    return storybookAIUnavailable(
      'text.generate',
      reason,
      userMessageForRuntimeFailure(reason),
      error instanceof Error ? error.message : String(error || 'Runtime text generation failed.'),
    );
  }
}

export async function invokeStorybookImage(input: {
  prompt: string;
  surfaceId: string;
}): Promise<StorybookImageResult> {
  if (!input.prompt.trim()) {
    return storybookAIUnavailable('image.generate', 'input-invalid', '请先填写图片描述。');
  }
  return storybookAIUnavailable(
    'image.generate',
    'capability-unavailable',
    '这里暂不支持生成图片。',
  );
}

function reasonFromSdkError(error: unknown): StorybookAIUnavailableReason {
  const reason =
    error && typeof error === 'object'
      ? String((error as { reasonCode?: unknown }).reasonCode || '').toUpperCase().replaceAll('-', '_')
      : '';
  if (reason === 'STORYBOOK_TEXT_INPUT_INVALID') return 'input-invalid';
  if (reason.includes('AUTH_CONTEXT_MISSING')) return 'auth-context-missing';
  if (/(?:UNAUTHORIZED|SESSION_EXPIRED|TOKEN_EXPIRED|TOKEN_REVOKED)/u.test(reason)) {
    return 'principal-unauthorized';
  }
  if (reason.includes('METHOD_UNAVAILABLE')) return 'sdk-method-unavailable';
  if (reason === 'AI_CONFIG_REVISION_CONFLICT') return 'ai-config-changed';
  if (reason.includes('AI_CONFIG_NOT_FOUND')) return 'ai-binding-missing';
  return 'runtime-call-failed';
}

function userMessageForRuntimeFailure(reason: StorybookAIUnavailableReason): string {
  switch (reason) {
    case 'auth-context-missing':
    case 'principal-unauthorized':
      return '请在 Nimi Center 重新登录后重试。';
    case 'ai-config-changed':
      return '本次生成时文字模型配置发生了变化，输入已保留。';
    case 'ai-binding-missing':
      return '本次生成没有可用的文字模型，输入已保留。';
    case 'input-invalid':
      return '文本生成输入不符合当前限制。';
    case 'sdk-method-unavailable':
    case 'capability-unavailable':
      return '当前版本暂不支持这项生成操作。';
    case 'runtime-not-ready':
    case 'runtime-call-failed':
      return '这段内容没有生成，请检查连接后重试。';
  }
}

function exactText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value) {
    throw inputError(`${field} must be exact non-empty text.`);
  }
  return value;
}

function optionalNumber(
  value: unknown,
  minimum: number,
  maximum: number,
  field: string,
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw inputError(`Explicit ${field} is outside the text-generation limits.`);
  }
  return value;
}

function optionalInteger(
  value: unknown,
  minimum: number,
  maximum: number,
  field: string,
): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) {
    throw inputError(`Explicit ${field} is outside the text-generation limits.`);
  }
  return Number(value);
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function inputError(message: string): Error {
  return Object.assign(new Error(message), { reasonCode: 'STORYBOOK_TEXT_INPUT_INVALID' });
}
