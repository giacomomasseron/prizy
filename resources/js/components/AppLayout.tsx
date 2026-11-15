import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useMatch } from 'react-router-dom';
import { useRealtimeNotifications } from '../features/notifications/useRealtime';
import CommandPalette from '../features/search/CommandPalette';
import { useIssueDrawers } from '../features/issues/useIssueDrawers';
import { PeekDrawer } from '../features/issues/PeekDrawer';
import { CreateIssueDrawer } from '../features/issues/CreateIssueDrawer';
import { ProjectSidebar } from '../features/projects/ProjectSidebar';
import { TodaySidebar } from '../features/today/TodaySidebar';
import { GlobalSidebar } from './GlobalSidebar';
import { HIDE_ID } from './SidebarNav';
import { useFontScale } from '../lib/fontScale';
import { useMe } from '../auth/useAuth';
import { canDevelop as canDevelopFor } from '../auth/capabilities';

export default function AppLayout() {
    useRealtimeNotifications();
    const { peekId, createOpen, createStatus, openCreate, openPeek, close } = useIssueDrawers();
    const { scale } = useFontScale();
    const me = useMe();
    const canDevelop = canDevelopFor(me.data);

    const [navHidden, setNavHidden] = useState<boolean>(() => {
        try { return localStorage.getItem('prizy-nav-hidden') === '1'; } catch { return false; }
    });
    const collapse = useCallback(() => {
        setNavHidden((h) => {
            const next = !h;
            try { localStorage.setItem('prizy-nav-hidden', next ? '1' : '0'); } catch { /* ignore */ }
            return next;
        });
    }, []);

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
    const tabRef = useRef<HTMLButtonElement>(null);
    // « hands the focus to the edge tab, and the tab hands it back to «, so it never drops to the page.
    const focusAfter = useRef<'tab' | 'hide' | null>(null);
    useEffect(() => {
        const target = focusAfter.current;
        focusAfter.current = null;
        if (target === 'tab') tabRef.current?.focus();
        if (target === 'hide') document.getElementById(HIDE_ID)?.focus();
    }, [navHidden]);
    const hide = useCallback(() => { focusAfter.current = 'tab'; collapse(); }, [collapse]);

    // [ hides the bar and brings it back, on every page.
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
            const el = document.activeElement;
            const editable = el instanceof HTMLElement && (el.isContentEditable || (el.getAttribute('contenteditable') ?? 'false') !== 'false');
            if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || editable) return;
            // Not under an open overlay (the ⌘K palette, the peek or create drawer): the key belongs to it.
            const paletteOpen = !!document.querySelector('[role="dialog"][aria-label="Command palette"]');
            if (paletteOpen || peekId || createOpen) return;
            collapse();
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [collapse, peekId, createOpen]);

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
                    {projectMatch ? <ProjectSidebar projectId={projectMatch.params.id!} />
                        : onToday ? <TodaySidebar onHide={hide} />
                            : <GlobalSidebar onCollapse={hide} />}
                </aside>
            )}
            {/* The bar is hidden: a tab half-way down the left edge brings it back. Width and colours are classes,
                so hovering widens it and turns it to ink. */}
            {navHidden && (
                <button
                    ref={tabRef}
                    type="button"
                    aria-label="Show sidebar"
                    title="Show sidebar ( [ )"
                    onClick={() => { focusAfter.current = 'hide'; collapse(); }}
                    className="w-[22px] hover:w-[30px] bg-bg2 hover:bg-fg text-fg2 hover:text-bg border-border2 hover:border-fg"
                    style={{
                        position: 'fixed', left: 0, top: '50%', transform: 'translateY(-50%)', zIndex: 20, height: 72, padding: 0,
                        borderStyle: 'solid', borderWidth: 'var(--line)', borderLeftWidth: 0, borderRadius: '0 14px 14px 0',
                        cursor: 'pointer', fontSize: 14, fontWeight: 800, fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                >
                    <span aria-hidden="true">›</span>
                </button>
            )}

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
