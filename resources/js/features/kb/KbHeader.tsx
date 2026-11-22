import type { ReactNode } from 'react';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { SearchLink } from '../../components/SearchLink';
import { useMe } from '../../auth/useAuth';
import { canDevelop } from '../../auth/capabilities';
import { headerBar, headerSub, headerTitle } from './kbStyles';

/** The v2 top bar of every KB page. The title is a div, never a heading: the library's h1 is its scope title. */
export function KbHeader({ title, subtitle, action }: { title: string; subtitle: string; /** The page's main action, after the help-center link (the library's "＋ New article"). */ action?: ReactNode }) {
    // ⌕ opens Advanced search, a tracker page: only for those who can reach it.
    const me = useMe();
    return (
        <header style={headerBar}>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div data-testid="kb-header-title" style={headerTitle}>{title}</div>
                <div style={headerSub}>{subtitle}</div>
            </div>
            <a
                href="/help"
                target="_blank"
                rel="noreferrer"
                className="text-fg hover:text-accent"
                style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', textDecoration: 'none' }}
            >
                Customer help center ↗
            </a>
            {action}
            {canDevelop(me.data) && <SearchLink compact />}
            <ThemeToggle />
        </header>
    );
}
