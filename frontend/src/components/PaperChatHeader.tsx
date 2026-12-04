import { Activity, Brain, CalendarClock, Database, History, PanelRight, Users } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { openGroupMemberPicker } from '@/lib/teamNavigation';
import { openAppPanel } from './AppPanels';
import { useRuntimeQuota } from './QuotaBars';

export function PaperChatHeader({ filesOpen, filesAvailable, onToggleFiles }: { filesOpen: boolean; filesAvailable: boolean; onToggleFiles: () => void }) {
  const { sessions, activeSessionId, members, membersAsync, locale } = useWorkspace();
  const quotas = useRuntimeQuota();
  const zh = locale === 'zh';
  const session = sessions.find(item => item.id === activeSessionId);
  const working = members.filter(member => member.status === 'run').length;
  const subtitle = membersAsync.loading
    ? (zh ? '正在加载成员…' : 'Loading members…')
    : membersAsync.error
      ? (zh ? '成员信息不可用' : 'Members unavailable')
      : working > 0
        ? (zh ? `${members.length} 位成员 · ${working} 位正在工作` : `${members.length} members · ${working} working`)
        : (zh ? `${members.length} 位成员` : `${members.length} members`);
  const nowSec = Date.now() / 1000;
  const topQuota = quotas[0];
  const topPercent = topQuota
    ? Math.max(
        topQuota.primary && (!topQuota.primary.resets_at || topQuota.primary.resets_at > nowSec)
          ? topQuota.primary.used_percent
          : 0,
        topQuota.secondary && (!topQuota.secondary.resets_at || topQuota.secondary.resets_at > nowSec)
          ? topQuota.secondary.used_percent
          : 0,
      )
    : 0;
  const topCooldownMin = topQuota?.cooldown_until && topQuota.cooldown_until > nowSec
    ? Math.max(1, Math.ceil((topQuota.cooldown_until - nowSec) / 60))
    : null;
  const quotaLevel = topCooldownMin !== null || topPercent >= 90 ? 'high' : topPercent >= 80 ? 'mid' : 'ok';
  const quotaLabel = topCooldownMin !== null
    ? (zh ? `${topQuota?.runner} 冷却 ${topCooldownMin}m` : `${topQuota?.runner} ${topCooldownMin}m`)
    : topQuota
      ? `${topQuota.runner} ${Math.round(topPercent)}%`
      : (zh ? '额度' : 'Quotas');
  const tool = (label: string, onClick: () => void, icon: React.ReactNode) => (
    <button type="button" className="paper-icon-button" aria-label={label} title={label} onClick={onClick}>{icon}</button>
  );
  return <header className="paper-chat-heading">
    <div><h1>{session?.title ?? (zh ? '协作聊天' : 'Team chat')}</h1><p>{subtitle}</p></div>
    <div className="paper-chat-actions">
      <button
        type="button"
        className="paper-quota-pill"
        data-level={quotaLevel}
        title={zh ? '查看实时额度与自动换家策略' : 'View subscription quotas and auto-failover'}
        onClick={() => openAppPanel('quota')}
      >
        <i className="paper-quota-dot" aria-hidden="true" />
        <Activity size={13} />
        <span>{quotaLabel}</span>
      </button>
      {tool(zh ? '历史证据召回 (Brain Recall)' : 'Brain Recall (Evidence)', () => openAppPanel('recall'), <Database size={20} />)}
      {tool(zh ? '共享大脑' : 'Shared brain', () => openAppPanel('brain'), <Brain size={20} />)}
      {tool(zh ? '定时任务' : 'Schedules', () => openAppPanel('schedules'), <CalendarClock size={20} />)}
      {tool(zh ? '活动记录' : 'Activity log', () => openAppPanel('activity'), <History size={20} />)}
      <span className="paper-chat-actions-divider" aria-hidden="true" />
      {tool(zh ? '添加成员' : 'Add members', openGroupMemberPicker, <Users size={20} />)}
      <button type="button" className="paper-icon-button" aria-label={zh ? '文件与变更' : 'Files and changes'} disabled={!filesAvailable} title={filesAvailable ? (zh ? '文件与变更' : 'Files and changes') : (zh ? '请放大窗口查看文件与变更' : 'Widen the window to view files and changes')} aria-pressed={filesOpen} onClick={onToggleFiles}><PanelRight size={20} /></button>
    </div>
  </header>;
}
