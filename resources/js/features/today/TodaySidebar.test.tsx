import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { PlanItem, Project } from '../../lib/types';
import { TodaySidebar } from './TodaySidebar';

// Today v2: the Today page's own left bar.
function j(body: unknown) {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function project(id: string, name: string, color = '#5b8def'): Project {
    return {
        id, name, color, description: null, icon: null, status: 'in_progress', team_id: null, start_date: null, target_date: null,
        lead_id: null, priority: 'no_priority', created_by: 'u1', created_at: '', updated_at: '',
    };
}

function planned(id: string, proj: { id: string; name: string; color: string } | null): PlanItem {
    return {
        issue: { id, identifier: `PRZ-${id.toUpperCase()}`, title: id, status: 'todo', priority: 'no_priority', estimate: null, project: proj },
        minutes: 60, position: 1, tag: null, reason: null, can_undo: false,
    };
}

/** null: /workspace fails. */
type WorkspaceWorld = { name: string; color: string | null } | null;
interface World { developer?: boolean; unread?: number; items?: PlanItem[]; projects?: Project[]; teams?: { id: string; name: string }[]; workspace?: WorkspaceWorld }
let fetchMock: ReturnType<typeof vi.fn>;

function stub({ developer = true, unread = 0, items = [], projects = [], teams = [{ id: 't1', name: 'Platform team' }], workspace = { name: 'Northwind', color: '#3f74d6' } }: World = {}) {
    fetchMock = vi.fn(async (url: string) => {
        const u = String(url);
        if (u.endsWith('/workspace')) {
            return workspace
                ? j({ data: { id: 'w1', slug: 'northwind', helpdesk_enabled: true, tracker_enabled: true, member_count: 3, team_count: 1, ...workspace } })
                : new Response(JSON.stringify({ message: 'Server Error' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
        }
        if (u.includes('/members')) return j({ data: [] });
        if (u.includes('/me/plan')) return j({ data: { capacity_minutes: 360, items, done_today: [] } });
        if (u.endsWith('/me')) return j({ data: { id: 'u1', workspace_id: 'w1', name: 'Alex Rivera', email: 'a@e.com', admin_level: 'member', is_developer: developer, is_agent: false, email_digest_frequency: 'off' } });
        if (u.includes('/unread-count')) return j({ data: { count: unread } });
        if (u.includes('/teams')) return j({ data: teams.map((t) => ({ ...t, identifier: 'PLT', color: '#6d69f2', created_at: '', updated_at: '' })), links: { next: null } });
        if (u.includes('/projects')) return j({ data: projects, links: { next: null } });
        return j({ data: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
}

function Where() {
    const loc = useLocation();
    return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

function renderSidebar(world: World = {}, onHide = () => {}) {
    stub(world);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <MemoryRouter initialEntries={['/today']}>
                <Routes><Route path="*" element={<><TodaySidebar onHide={onHide} /><Where /></>} /></Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

beforeEach(() => { try { localStorage.clear(); } catch { /* ignore */ } });
afterEach(() => { vi.unstubAllGlobals(); });

describe('Today v2: the left bar', () => {
    it('shows the name, a Hide button with its [ shortcut, and + New issue (no search, no C hint)', async () => {
        const onHide = vi.fn();
        const user = userEvent.setup();
        renderSidebar({}, onHide);

        expect(screen.getByText('Prizy')).toBeInTheDocument();
        const hide = screen.getByRole('button', { name: 'Hide sidebar' });
        expect(hide).toHaveAttribute('title', 'Hide sidebar ( [ )');
        expect(hide).toHaveTextContent('«');
        await user.click(hide);
        expect(onHide).toHaveBeenCalledOnce();

        const create = await screen.findByRole('button', { name: '+ New issue' });
        await user.click(create);
        expect(screen.getByTestId('where')).toHaveTextContent('/today?create=1');
        expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    });

    it('puts the workspace card between the header and + New issue: its mark, name and address, opening its settings', async () => {
        renderSidebar();

        const card = await screen.findByTitle('Workspace settings');
        expect(card.tagName).toBe('A');
        expect(card).toHaveAttribute('href', '/settings/general');
        expect(within(card).getByText('Northwind')).toBeInTheDocument();
        // The address is the page's own host: northwind.prizy.dev in the cloud, smoke.localhost:8001 in development.
        expect(window.location.host).not.toBe('');
        expect(within(card).getByText(window.location.host)).toBeInTheDocument();

        const mark = card.querySelector('[aria-hidden="true"]') as HTMLElement;
        expect(mark).toHaveTextContent(/^N$/);
        expect(mark.style.background).toBe('rgb(63, 116, 214)');
        expect(mark.style.color).toBe('rgb(255, 255, 255)');
        expect(mark.style.width).toBe('28px');
        expect(mark.style.borderRadius).toBe('9px');

        const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        expect(follows(screen.getByRole('button', { name: 'Hide sidebar' }), card)).toBe(true);
        expect(follows(card, await screen.findByRole('button', { name: '+ New issue' }))).toBe(true);
    });

    it('cuts a long workspace name and address short with an ellipsis', async () => {
        renderSidebar({ workspace: { name: 'Northwind Logistics and Freight Forwarding', color: '#3f74d6' } });
        const card = await screen.findByTitle('Workspace settings');
        for (const text of ['Northwind Logistics and Freight Forwarding', window.location.host]) {
            expect(within(card).getByText(text)).toHaveStyle({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
        }
    });

    it('writes the mark letter dark on a light colour, as the mark in Setup does', async () => {
        renderSidebar({ workspace: { name: 'Petals', color: '#c96b8f' } });
        const mark = (await screen.findByTitle('Workspace settings')).querySelector('[aria-hidden="true"]') as HTMLElement;
        expect(mark).toHaveTextContent(/^P$/);
        expect(mark.style.color).toBe('var(--on-hi)');
    });

    it('draws the mark in the default indigo for a workspace that never picked a colour', async () => {
        renderSidebar({ workspace: { name: 'Acme', color: null } });
        const mark = (await screen.findByTitle('Workspace settings')).querySelector('[aria-hidden="true"]') as HTMLElement;
        expect(mark.style.background).toBe('rgb(91, 87, 224)');
    });

    it('leaves the workspace card out when the workspace cannot be read', async () => {
        renderSidebar({ workspace: null });
        await screen.findByText('Alex Rivera');
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/workspace'))).toBe(true));
        await waitFor(() => expect(screen.queryByTitle('Workspace settings')).toBeNull());
        expect(screen.queryByText(window.location.host)).toBeNull();
    });

    it('offers + New issue only to those who can create issues, and asks a non-tracker user for no plan or projects', async () => {
        renderSidebar({ developer: false });
        await screen.findByText('Alex Rivera');
        expect(screen.queryByRole('button', { name: '+ New issue' })).toBeNull();
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/teams'))).toBe(true));
        expect(fetchMock.mock.calls.filter(([u]) => /\/me\/plan|\/projects/.test(String(u)))).toEqual([]);
    });

    it('lists Today (current, with the plan count), Inbox, My issues, My teams, My projects and Escalations, in that order', async () => {
        renderSidebar({ items: [planned('a', null), planned('b', null)], projects: [project('p1', 'Unified Inbox')] });
        const nav = within(screen.getByRole('navigation', { name: 'Your work' }));

        const today = nav.getByRole('link', { name: /Today/ });
        expect(today).toHaveAttribute('href', '/today');
        expect(today).toHaveAttribute('aria-current', 'page');
        await waitFor(() => expect(within(today).getByTestId('today-badge')).toHaveTextContent('2'));
        await waitFor(() => expect(nav.getByRole('link', { name: 'My issues' })).toHaveAttribute('href', '/issues?assignee_id=u1'));
        expect(nav.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '/notifications');
        expect(nav.getByRole('link', { name: 'Escalations' })).toHaveAttribute('href', '/issues?escalated=true');
        expect(nav.queryByRole('button', { name: 'Escalations' })).toBeNull();

        const rows = [
            today, nav.getByRole('link', { name: 'Inbox' }), nav.getByRole('link', { name: 'My issues' }),
            nav.getByRole('button', { name: 'My teams' }), await nav.findByRole('button', { name: 'My projects' }),
            nav.getByRole('link', { name: 'Escalations' }),
        ];
        for (let i = 1; i < rows.length; i++) {
            expect(rows[i - 1].compareDocumentPosition(rows[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        for (const row of rows) {
            expect(row.style.fontSize).toBe('15px');
            const icon = row.querySelector('svg') as SVGElement;
            expect(icon, row.textContent ?? '').not.toBeNull();
            expect(icon.getAttribute('width')).toBe('16');
            expect(icon.parentElement).toHaveAttribute('aria-hidden', 'true');
        }
    });

    it('drops Escalations when the workspace has no support desk', async () => {
        renderSidebar({ workspace: { name: 'Northwind', color: '#3f74d6', helpdesk_enabled: false } as never });
        const nav = within(screen.getByRole('navigation', { name: 'Your work' }));
        await waitFor(() => expect(nav.queryByRole('link', { name: 'Escalations' })).toBeNull());
        expect(nav.getByRole('link', { name: 'Inbox' })).toBeInTheDocument();
    });

    it('shows the Today count even at 0', async () => {
        renderSidebar();
        await waitFor(() => expect(screen.getByTestId('today-badge')).toHaveTextContent('0'));
    });

    it('shows the unread count on Inbox in red, and none when everything is read', async () => {
        renderSidebar({ unread: 4 });
        const inbox = await screen.findByRole('link', { name: 'Inbox, 4 unread' });
        const badge = within(inbox).getByText('4');
        expect(badge.style.background).toBe('var(--red)');
        expect(badge.style.color).toBe('var(--on-accent)');
    });

    it('hides the unread count at 0', async () => {
        renderSidebar({ unread: 0 });
        await screen.findByText('Alex Rivera');
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/unread-count'))).toBe(true));
        expect(screen.getByRole('link', { name: 'Inbox' })).toHaveTextContent(/^Inbox$/);
    });

    it('lists Workspace: Issues, Projects and Roadmap, each with its icon and no Cycles row', async () => {
        renderSidebar();
        const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
        expect(nav.getAllByRole('link').map((l) => l.textContent)).toEqual(['Issues', 'Projects', 'Roadmap']);
        expect(nav.getByRole('link', { name: 'Issues' })).toHaveAttribute('href', '/issues');
        expect(nav.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
        expect(nav.getByRole('link', { name: 'Roadmap' })).toHaveAttribute('href', '/roadmap');
        for (const link of nav.getAllByRole('link')) expect(link.querySelector('svg')).not.toBeNull();
    });

    it('My teams is open with each team closed; a team opens to its own Issues, Cycles and Projects', async () => {
        const user = userEvent.setup();
        renderSidebar();
        const nav = within(screen.getByRole('navigation', { name: 'Your work' }));
        expect(nav.getByRole('button', { name: 'My teams' })).toHaveAttribute('aria-expanded', 'true');
        const team = await nav.findByRole('button', { name: /Platform team/ });
        expect(team).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('link', { name: 'Cycles' })).toBeNull();
        const square = team.querySelector('[aria-hidden="true"]') as HTMLElement;
        expect(square.style.width).toBe('20px');
        expect(square.style.background).toBe('rgb(109, 105, 242)');

        await user.click(team);
        const links = within(screen.getByTestId('team-links-t1'));
        expect(links.getAllByRole('link').map((l) => l.textContent)).toEqual(['Issues', 'Cycles', 'Projects']);
        expect(links.getByRole('link', { name: 'Issues' })).toHaveAttribute('href', '/issues?team_id=t1');
        expect(links.getByRole('link', { name: 'Cycles' })).toHaveAttribute('href', '/teams/t1/cycles');
        expect(links.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects?team_id=t1');
        // Today's bar has no + for a new team: the mockup draws none.
        expect(screen.queryByRole('link', { name: 'New team' })).toBeNull();
    });

    it('My teams folds away', async () => {
        const user = userEvent.setup();
        renderSidebar();
        const nav = within(screen.getByRole('navigation', { name: 'Your work' }));
        await nav.findByRole('button', { name: /Platform team/ });
        await user.click(nav.getByRole('button', { name: 'My teams' }));
        expect(nav.getByRole('button', { name: 'My teams' })).toHaveAttribute('aria-expanded', 'false');
        expect(nav.queryByRole('button', { name: /Platform team/ })).toBeNull();
    });

    it('lists My projects by name with their initial, each with its count on today\'s plan', async () => {
        const engine = { id: 'p2', name: 'Escalation Engine', color: '#b06ae0' };
        renderSidebar({
            projects: [project('p1', 'Unified Inbox'), project('p2', 'Escalation Engine', '#b06ae0')],
            items: [planned('a', engine), planned('b', engine), planned('d', null)],
        });

        const nav = within(await screen.findByRole('group', { name: 'My projects' }));
        await waitFor(() => expect(nav.getAllByRole('link')).toHaveLength(2));
        await waitFor(() => expect(nav.getAllByRole('link')[0]).toHaveTextContent('Escalation Engine2 on today’s plan'));
        const links = nav.getAllByRole('link');
        expect(links.map((l) => l.getAttribute('href'))).toEqual(['/projects/p2', '/projects/p1']);
        expect(links[1]).toHaveTextContent(/^UUnified Inbox$/);
        const badge = links[0].querySelector('[aria-hidden="true"]') as HTMLElement;
        expect(badge).toHaveTextContent('E');
        expect(badge.style.borderRadius).toBe('7px');
        expect(badge.style.background).toBe('rgb(176, 106, 224)');
        expect(within(links[0]).getByTitle('On today’s plan')).toHaveTextContent('2');
        expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/projects?filter[mine]=true&filter[status]=planning,in_progress,paused'))).toBe(true);
    });

    it('lists only the projects the server calls yours: a plan item\'s project it left out (a finished one) stays out', async () => {
        renderSidebar({
            projects: [project('p1', 'Unified Inbox')],
            items: [planned('c', { id: 'p3', name: 'Shipped project', color: '#3a9a68' })],
        });

        const nav = within(await screen.findByRole('group', { name: 'My projects' }));
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/me/plan'))).toBe(true));
        expect(nav.getAllByRole('link').map((l) => l.textContent)).toEqual(['UUnified Inbox']);
    });

    it('leaves My projects out when you have none', async () => {
        renderSidebar();
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/projects'))).toBe(true));
        await screen.findByText('Alex Rivera');
        expect(screen.queryByRole('group', { name: 'My projects' })).toBeNull();
        expect(screen.queryByText('My projects')).toBeNull();
    });

    it('My projects folds away', async () => {
        const user = userEvent.setup();
        renderSidebar({ projects: [project('p1', 'Unified Inbox')] });
        const toggle = await screen.findByRole('button', { name: 'My projects' });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('link', { name: 'Unified Inbox' })).toBeInTheDocument();
        await user.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('link', { name: 'Unified Inbox' })).toBeNull();
    });

    it('ends with you and your team, your account menu, ⚙ to the settings, and a round theme toggle', async () => {
        const user = userEvent.setup();
        renderSidebar();
        expect(await screen.findByText('Alex Rivera')).toBeInTheDocument();
        // Your first team, under your name (the same team is also a row of My teams).
        expect(await within(screen.getByTestId('user-menu-trigger')).findByText('Platform team')).toBeInTheDocument();

        // The account block takes the free width, so the toggle sits at the right edge and a long name ellipsizes.
        expect(screen.getByTestId('user-menu-trigger').parentElement).toHaveStyle({ display: 'block', minWidth: '0px' });
        await user.click(screen.getByTestId('user-menu-trigger'));
        expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Logout' })).toBeInTheDocument();

        const theme = screen.getByRole('button', { name: /switch to/i });
        const settings = screen.getByRole('link', { name: 'Settings' });
        expect(settings).toHaveAttribute('href', '/settings');
        expect(settings.nextElementSibling).toBe(theme);
        expect(theme.style.borderRadius).toBe('50%');
        expect(theme.style.borderStyle).toBe('solid');
        expect(theme.className).toContain('border-border2');
    });
});
