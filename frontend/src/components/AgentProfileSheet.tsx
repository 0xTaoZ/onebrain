import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { agentRuntimeApi, chatAgentsApi, chatSessionsApi, projectApi, sessionAgentsApi } from '@/lib/api';
import type { BackendChatAgent, BackendChatSessionAgent } from '@/types';
import type { ModelCatalog, ModelPreset, ProjectMemberWithRuntime } from '../../../shared/types';

type Profile = {
  agent: BackendChatAgent;
  member: BackendChatSessionAgent;
  projectMember?: ProjectMemberWithRuntime;
};

const EFFORT_LABELS: Record<string, { zh: string; en: string }> = {
  low: { zh: '低', en: 'Low' },
  medium: { zh: '中', en: 'Medium' },
  high: { zh: '高', en: 'High' },
  xhigh: { zh: '很高', en: 'Extra high' },
  max: { zh: '最高', en: 'Max' },
  ultra: { zh: '极限', en: 'Ultra' },
};

export function AgentProfileSheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { activeSessionId, locale, refreshMembers } = useWorkspace();
  const zh = locale === 'zh';
  const [profile, setProfile] = useState<Profile>();
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [session, members] = await Promise.all([
          chatSessionsApi.get(activeSessionId),
          sessionAgentsApi.list(activeSessionId),
        ]);
        const member = members.find(item => item.id === memberId);
        if (!member) throw new Error(zh ? '找不到群成员' : 'Group member not found');
        const [agent, projectMembers] = await Promise.all([
          chatAgentsApi.get(member.agent_id),
          session.project_id ? projectApi.listMembers(session.project_id) : [],
        ]);
        const projectMember = projectMembers.find(item => item.id === member.project_member_id)
          ?? projectMembers.find(item => item.agent_id === agent.id);
        if (!active) return;
        setProfile({ agent, member, projectMember });
        setRole(agent.system_prompt);
        const config = projectMember?.execution_config ?? member.execution_config;
        setModel(config?.model_name ?? (projectMember ? '' : agent.model_name ?? ''));
        setEffort(config?.thinking_effort ?? '');
        const runner = projectMember?.execution_config.runner_type ?? member.execution_config?.runner_type ?? agent.runner_type;
        void agentRuntimeApi.modelCatalog(runner).then(result => {
          if (active) setCatalog(result);
        }).catch(() => undefined);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => { active = false; };
  }, [activeSessionId, memberId, zh]);

  const models = catalog?.models ?? [];
  const selected = models.find(item => item.id === model);
  // With "CLI default" selected, offer every level any listed model accepts.
  const efforts = useMemo(() => {
    if (selected) return selected.efforts;
    return [...new Set(models.flatMap(item => item.efforts))];
  }, [models, selected]);
  const effortLabel = (value: string) => {
    const label = EFFORT_LABELS[value];
    const text = label ? (zh ? `${label.zh}（${value}）` : label.en) : value;
    return selected?.default_effort === value ? `${text} · ${zh ? 'CLI 默认' : 'CLI default'}` : text;
  };

  const applyPreset = (preset: ModelPreset | null | undefined) => {
    if (!preset) return;
    setModel(preset.model);
    setEffort(preset.effort ?? '');
  };

  const pickModel = (next: string) => {
    setModel(next);
    const nextEfforts = models.find(item => item.id === next)?.efforts;
    if (effort && nextEfforts && !nextEfforts.includes(effort)) setEffort('');
  };

  const save = async () => {
    if (!profile || saving) return;
    const { agent, member, projectMember } = profile;
    setError('');
    setSaving(true);
    try {
      const chosenModel = model.trim();
      const chosenEffort = effort.trim();
      if (projectMember) {
        const current = projectMember.execution_config;
        if (chosenModel !== (current.model_name ?? '') || chosenEffort !== (current.thinking_effort ?? '')) {
          await projectApi.updateMember(projectMember.project_id, projectMember.id, {
            role: null,
            display_order: null,
            default_workspace_path: null,
            is_default: null,
            allowed_skill_ids: null,
            execution_config: { ...current, model_name: chosenModel || null, thinking_effort: chosenEffort || null },
          });
        }
      } else {
        const current = member.execution_config ?? {};
        const currentModel = current.model_name ?? agent.model_name ?? '';
        if (chosenModel !== currentModel || chosenEffort !== (current.thinking_effort ?? '')) {
          await sessionAgentsApi.update(activeSessionId, member.id, {
            workspace_path: null,
            allowed_skill_ids: null,
            model: { model_name: chosenModel || null, thinking_effort: chosenEffort || null },
          });
        }
      }
      if (role !== agent.system_prompt) {
        await chatAgentsApi.update(agent.id, {
          name: null, runner_type: null, tools_enabled: null, model_name: null,
          system_prompt: role,
        });
      }
      await refreshMembers();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const customModel = model && !selected ? model : '';

  return (
    <div className="ui-sheet-backdrop" onClick={saving ? undefined : onClose}>
      <form className="ui-sheet ui-agent-profile" role="dialog" aria-modal="true"
        aria-label={zh ? '成员设置' : 'Member settings'}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape' && !saving) onClose(); }}
        onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className="ui-sheet-head">
          <strong>{profile ? profile.agent.name : zh ? '成员设置' : 'Member settings'}</strong>
          <button type="button" className="ui-sheet-close" disabled={saving} onClick={onClose}
            aria-label={zh ? '关闭' : 'Close'}><X size={18} /></button>
        </div>
        {profile && <>
          {catalog && (catalog.value || catalog.strongest) && (
            <div className="ui-agent-role-options" aria-label={zh ? '快速选择' : 'Quick picks'}>
              <button type="button" disabled={saving || !catalog.value} onClick={() => applyPreset(catalog.value)}>
                {zh ? '省额度' : 'Save quota'}
              </button>
              <button type="button" disabled={saving || !catalog.strongest} onClick={() => applyPreset(catalog.strongest)}>
                {zh ? '最强' : 'Strongest'}
              </button>
            </div>
          )}
          <label>{zh ? '模型' : 'Model'}
            <select value={model} disabled={saving} onChange={event => pickModel(event.target.value)}>
              <option value="">{zh ? 'CLI 默认' : 'CLI default'}</option>
              {models.map(item => (
                <option key={item.id} value={item.id}>
                  {item.label === item.id ? item.id : `${item.label} (${item.id})`}
                </option>
              ))}
              {customModel && <option value={customModel}>{customModel}</option>}
            </select>
          </label>
          {efforts.length > 0 ? (
            <label>{zh ? '思考强度' : 'Thinking effort'}
              <select value={effort} disabled={saving} onChange={event => setEffort(event.target.value)}>
                <option value="">{zh ? 'CLI 默认' : 'CLI default'}</option>
                {efforts.map(value => <option key={value} value={value}>{effortLabel(value)}</option>)}
              </select>
            </label>
          ) : catalog && (
            <p className="ui-sheet-hint">{zh ? '这个 Agent 没有思考强度设置，由模型自己决定。' : 'This agent has no thinking-effort setting; the model decides.'}</p>
          )}
          <label>{zh ? '角色说明' : 'Role instructions'}
            <textarea value={role} disabled={saving} onChange={event => setRole(event.target.value)} rows={4} />
          </label>
          <div className="ui-agent-role-options">
            {(zh
              ? [['开发者', '实现任务并提供测试结果。'], ['审核员', '审查实际变更和测试，报告发现。'], ['研究员', '查证资料并提供来源。']]
              : [['Developer', 'Implement the task and report test results.'], ['Reviewer', 'Review actual changes and tests. Report findings.'], ['Researcher', 'Verify information and cite sources.']]
            ).map(([name, instructions]) => (
              <button key={name} type="button" disabled={saving} onClick={() => setRole(instructions)}>{name}</button>
            ))}
          </div>
          <p className="ui-sheet-hint">{zh
            ? `模型和思考强度只用于${profile.projectMember ? '这个项目里的' : '这个群里的'}这个成员，下一次运行起生效。角色说明用于这个 Agent 的所有会话。`
            : `Model and thinking effort apply to this member in ${profile.projectMember ? 'this project' : 'this group'}, from its next run. Role instructions apply to this agent across chats.`}
            {catalog && <>{' '}{zh ? `模型列表来自：${catalog.source}。` : `Models from: ${catalog.source}.`}</>}
          </p>
          <button className="ui-sheet-primary" type="submit" disabled={saving}>{zh ? '保存' : 'Save'}</button>
        </>}
        {error && <p role="alert">{error}</p>}
        {!profile && !error && <p role="status">{zh ? '加载中…' : 'Loading…'}</p>}
      </form>
    </div>
  );
}
