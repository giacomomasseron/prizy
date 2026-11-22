import { useCallback, useEffect, useRef, useState } from 'react';
import { HIDE_ID } from './SidebarNav';

/**
 * Hiding the left bar, shared by every layout that has one: the state (remembered in this browser), `[` to toggle it,
 * and the tab on the left edge that brings it back. `blocked` is true while an overlay owns the keyboard.
 */
export function useSidebarToggle(blocked = false) {
    const [hidden, setHidden] = useState<boolean>(() => {
        try { return localStorage.getItem('prizy-nav-hidden') === '1'; } catch { return false; }
    });
    const toggle = useCallback(() => {
        setHidden((h) => {
            const next = !h;
            try { localStorage.setItem('prizy-nav-hidden', next ? '1' : '0'); } catch { /* ignore */ }
            return next;
        });
    }, []);

    const tabRef = useRef<HTMLButtonElement>(null);
    // « hands the focus to the edge tab, and the tab hands it back to «, so it never drops to the page.
    const focusAfter = useRef<'tab' | 'hide' | null>(null);
    useEffect(() => {
        const target = focusAfter.current;
        focusAfter.current = null;
        if (target === 'tab') tabRef.current?.focus();
        if (target === 'hide') document.getElementById(HIDE_ID)?.focus();
    }, [hidden]);
    const hide = useCallback(() => { focusAfter.current = 'tab'; toggle(); }, [toggle]);

    // [ hides the bar and brings it back.
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
            const el = document.activeElement;
            const editable = el instanceof HTMLElement && (el.isContentEditable || (el.getAttribute('contenteditable') ?? 'false') !== 'false');
            if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || editable) return;
            // Not under an open overlay (the ⌘K palette, the peek or create drawer): the key belongs to it.
            const paletteOpen = !!document.querySelector('[role="dialog"][aria-label="Command palette"]');
            if (paletteOpen || blocked) return;
            toggle();
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [toggle, blocked]);

    // Width and colours are classes, so hovering widens the tab and turns it to ink.
    const edgeTab = hidden ? (
        <button
            ref={tabRef}
            type="button"
            aria-label="Show sidebar"
            title="Show sidebar ( [ )"
            onClick={() => { focusAfter.current = 'hide'; toggle(); }}
            className="w-[22px] hover:w-[30px] bg-bg2 hover:bg-fg text-fg2 hover:text-bg border-border2 hover:border-fg"
            style={{
                position: 'fixed', left: 0, top: '50%', transform: 'translateY(-50%)', zIndex: 20, height: 72, padding: 0,
                borderStyle: 'solid', borderWidth: 'var(--line)', borderLeftWidth: 0, borderRadius: '0 14px 14px 0',
                cursor: 'pointer', fontSize: 14, fontWeight: 800, fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
        >
            <span aria-hidden="true">›</span>
        </button>
    ) : null;

    return { hidden, hide, edgeTab };
}
