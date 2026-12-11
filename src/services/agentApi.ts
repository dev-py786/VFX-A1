import type { AgentChatMessage, AgentSkill, AgentToolAction } from '../types/agent';
import type { NativeAiProvider } from '../types/studio';

export async function requestAgentTurn(input: {
  providerKey: NativeAiProvider;
  modelName?: string;
  messages: AgentChatMessage[];
  projectContext: string;
  skills: AgentSkill[];
  finalizeOnly?: boolean;
  signal?: AbortSignal;
}): Promise<{ reply: string; actions: AgentToolAction[]; modelUsed: string }> {
  const response = await fetch('/api/ai/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({
      providerKey: input.providerKey,
      modelName: input.modelName,
      finalizeOnly: Boolean(input.finalizeOnly),
      messages: input.messages.slice(-14).map((message) => ({
        role: message.role,
        content: [
          message.content,
          ...(message.actions?.length
            ? ['Previous tool results: ' + message.actions.map((action) =>
                action.tool + ' => ' + (action.success ? 'SUCCESS' : 'FAILED') + ': ' + action.result +
                (action.data !== undefined ? ' | data=' + JSON.stringify(action.data).slice(0, 6500) : '')
              ).join('\\n')]
            : []),
        ].join('\\n\\n').slice(0, 7000),
      })),
      projectContext: input.projectContext.slice(0, 28000),
      skills: input.skills.filter((skill) => skill.enabled).slice(0, 12).map((skill) => ({
        name: skill.name.slice(0, 100),
        description: skill.description.slice(0, 500),
        instructions: skill.instructions.slice(0, 2500),
        toolIds: skill.toolIds.slice(0, 24),
      })),
    }),
  });

  const data = await response.json() as {
    ok: boolean;
    reply?: string;
    actions?: AgentToolAction[];
    modelUsed?: string;
    message?: string;
  };

  if (!response.ok || !data.ok || typeof data.reply !== 'string') {
    throw new Error(data.message || 'Agent request failed. Check the selected AI provider and try again.');
  }

  return {
    reply: data.reply,
    actions: Array.isArray(data.actions) ? data.actions.slice(0, 6) : [],
    modelUsed: data.modelUsed ?? input.modelName ?? input.providerKey,
  };
}
