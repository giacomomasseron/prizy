import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';

/**
 * ⌕ at the right of a page's top bar: opens Advanced search. On that page it is drawn as the current one (an ink ring).
 * `compact` is the Knowledge Base's smaller, thin-bordered toolbar size.
 */
export function SearchLink({ current = false, compact = false }: { current?: boolean; compact?: boolean }) {
    const size = compact ? 30 : 34;
    const style: CSSProperties = {
        width: size, height: size, boxSizing: 'border-box', borderRadius: '50%', borderStyle: 'solid', borderWidth: compact ? 1 : 'var(--line)',
        fontSize: 15, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, textDecoration: 'none',
    };
    // The breadcrumb already names the current page, so the ring is only drawn.
    if (current) return <span aria-hidden="true" title="Search" className="border-fg bg-panel text-fg" style={style}>⌕</span>;
    const colours = compact ? 'border-border bg-transparent text-fg2 hover:bg-hover hover:text-fg' : 'border-border bg-panel text-fg2 hover:border-border2 hover:text-fg';
    return <Link to="/search" title="Search" aria-label="Search" className={colours} style={style}>⌕</Link>;
}
