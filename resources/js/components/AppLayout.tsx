import { useEffect } from 'react';
import { Outlet, useMatch } from 'react-router-dom';
import { useRealtimeNotifications } from '../features/notifications/useRealtime';
import CommandPalette from '../features/search/CommandPalette';
import { useIssueDrawers } from '../features/issues/useIssueDrawers';
import { PeekDrawer } from '../features/issues/PeekDrawer';
import { CreateIssueDrawer } from '../features/issues/CreateIssueDrawer';
import { ProjectSidebar } from '../features/projects/ProjectSidebar';
import { TodaySidebar } from '../features/today/TodaySidebar';
import { GlobalSidebar } from './GlobalSidebar';
import { useSidebarToggle } from './useSidebarToggle';
import { useFontScale } from '../lib/fontScale';
import { useMe } from '../auth/useAuth';
import { canDevelop as canDevelopFor } from '../auth/capabilities';

export default function AppLayout() {
    useRealtimeNotifications();
    const { peekId, createOpen, createStatus, openCreate, openPeek, close } = useIssueDrawers();
    const { scale } = useFontScale();
    const me = useMe();
    const canDevelop = canDevelopFor(me.data);

    const { hidden: navHidden, hide, edgeTab } = useSidebarToggle(!!peekId || createOpen);

    // C hotkey: open the create-issue drawer when not typing and no overlay is open
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.key !== 'c' || e.metaKey || e.ctrlKey || e.altKey) return;
            if (!canDevelop) return; // non-developers can't create issues
            const el = document.activeElement;
            const inInput =
                el instanceof HTMLInputElement ||
                el instanceof HTMLTextAreaElement ||
                el?.getAttribute('contenteditable') === 'true';
            const paletteOpen = !!document.querySelector('[role="dialog"][aria-label="Command palette"]');
            if (!inInput && !paletteOpen && !peekId && !createOpen) {
                openCreate();
            }
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [peekId, createOpen, openCreate, canDevelop]);

    const projectMatch = useMatch('/projects/:id/*');
    // Today has its own left bar (the Today v2 design).
    const onToday = useMatch('/today') !== null;

    return (
        <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', position: 'relative' }} className="bg-bg text-fg">
            {/* ── Sidebar ── */}
            {!navHidden && (
                <aside
                    aria-label="Sidebar"
                    style={{
                        width: 240,
                        flexShrink: 0,
                        background: 'var(--bg2)',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        padding: onToday ? '18px 14px 14px' : '18px 8px 12px',
                        boxSizing: 'border-box',
                    }}
                >
                    {projectMatch ? <ProjectSidebar projectId={projectMatch.params.id!} onHide={hide} />
                        : onToday ? <TodaySidebar onHide={hide} />
                            : <GlobalSidebar onCollapse={hide} />}
                </aside>
            )}
            {edgeTab}

            {/* ── Main content (zoom = user text-size preference from the toolbar). ── */}
            <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg)', overflow: 'auto', zoom: scale }}>
                <Outlet />
            </main>

            {/* Globally mounted — preserved from original AppLayout */}
            <CommandPalette />
            <PeekDrawer issueId={peekId} onClose={close} />
            {/* A created issue opens in the peek drawer, which takes the composer's place. */}
            <CreateIssueDrawer open={createOpen} initialStatus={createStatus} onClose={close} onCreated={openPeek} />
        </div>
    );
}
