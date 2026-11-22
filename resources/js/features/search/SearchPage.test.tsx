import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import SearchPage from './SearchPage';

function wrap(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (String(url).includes('/search/issues')) {
            return new Response(JSON.stringify({ data: [
                { id: 'i1', title: 'Fix login bug', status: 'todo', priority: 'high', team_id: 't1', project_id: null, assignee_id: null, created_by: 'u', archived_at: null, created_at: '', updated_at: '', labels: [] },
            ], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }));
});

describe('SearchPage', () => {
    it('draws ⌕ at the right of the top bar as the current page (an ink ring), not as a link to itself', async () => {
        wrap(<SearchPage />);
        await screen.findByText('Fix login bug');
        expect(screen.queryByRole('link', { name: 'Search' })).toBeNull();
        const ring = screen.getByTitle('Search');
        expect(ring).toHaveTextContent('⌕');
        expect(ring.className).toContain('border-fg');
        expect(ring.parentElement!.style.marginLeft).toBe('auto');
    });
    it('browses results on load (empty query) and highlights the query match', async () => {
        wrap(<SearchPage />);
        expect(await screen.findByText('Fix login bug')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText(/search/i), { target: { value: 'login' } });
        // highlighted fragment carries the accent style / a mark testid
        expect(await screen.findByTestId('hl')).toHaveTextContent('login');
    });

    it('shows the empty state when there are no results', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 })));
        wrap(<SearchPage />);
        expect(await screen.findByText(/Nothing matches/i)).toBeInTheDocument();
    });
});

describe('Save this view', () => {
    it('opens a name input and POSTs to /saved-views with the current filters and sort, then shows a toast', async () => {
        const fetcher = vi.fn(async (url: string, opts?: { method?: string; body?: string }) => {
            if (String(url).includes('/saved-views') && opts?.method === 'POST') {
                return new Response(
                    JSON.stringify({
                        data: {
                            id: 'sv1', name: 'My Search View', created_by: 'u1',
                            definition: { filter: {}, sort: 'updated', view_type: 'list' },
                            created_at: '', updated_at: '',
                        },
                    }),
                    { status: 201 },
                );
            }
            if (String(url).includes('/saved-views')) {
                return new Response(JSON.stringify({ data: [] }), { status: 200 });
            }
            if (String(url).includes('/search/issues')) {
                return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
            }
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        });
        vi.stubGlobal('fetch', fetcher);
        wrap(<SearchPage />);

        fireEvent.click(screen.getByRole('button', { name: /save this view/i }));
        const nameInput = await screen.findByPlaceholderText(/view name/i);
        fireEvent.change(nameInput, { target: { value: 'My Search View' } });
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        await waitFor(() => {
            const postCalls = fetcher.mock.calls.filter(
                (args: unknown[]) =>
                    String(args[0]).includes('/saved-views') &&
                    (args[1] as { method?: string } | undefined)?.method === 'POST',
            );
            expect(postCalls.length).toBeGreaterThan(0);
            const body = JSON.parse((postCalls[0][1] as { body: string }).body);
            expect(body.name).toBe('My Search View');
            expect(body.definition.view_type).toBe('list');
            expect(body.definition.sort).toBe('updated');
            expect(body.definition.filter).toEqual({});
        });

        expect(await screen.findByText(/view saved/i)).toBeInTheDocument();
    });

    it('shows inline error and keeps input open on 422', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string, opts?: { method?: string }) => {
                if (String(url).includes('/saved-views') && opts?.method === 'POST') {
                    return new Response(
                        JSON.stringify({ title: 'Error', detail: 'Name already taken.' }),
                        { status: 422 },
                    );
                }
                if (String(url).includes('/saved-views')) {
                    return new Response(JSON.stringify({ data: [] }), { status: 200 });
                }
                if (String(url).includes('/search/issues')) {
                    return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
                }
                return new Response(JSON.stringify({ data: [] }), { status: 200 });
            }),
        );
        wrap(<SearchPage />);

        fireEvent.click(screen.getByRole('button', { name: /save this view/i }));
        fireEvent.change(await screen.findByPlaceholderText(/view name/i), { target: { value: 'Duplicate' } });
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        expect(await screen.findByText(/Name already taken/i)).toBeInTheDocument();
        // Input must remain open after error
        expect(screen.getByPlaceholderText(/view name/i)).toBeInTheDocument();
    });
});

describe('Pagination', () => {
    it('starts with Prev disabled and clicking Next requests page 2; shows Page X of Y', async () => {
        const fetcher = vi.fn(async (url: string) => {
            if (String(url).includes('/search/issues')) {
                return new Response(
                    JSON.stringify({
                        data: [
                            { id: 'i1', title: 'Fix login bug', status: 'todo', priority: 'high', team_id: 't1', project_id: null, assignee_id: null, created_by: 'u', archived_at: null, created_at: '', updated_at: '', labels: [] },
                        ],
                        meta: { current_page: 1, last_page: 3 },
                    }),
                    { status: 200 },
                );
            }
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        });
        vi.stubGlobal('fetch', fetcher);
        wrap(<SearchPage />);

        // Wait for results to load
        expect(await screen.findByText('Fix login bug')).toBeInTheDocument();

        // Shows "Page 1 of 3"
        expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();

        // Prev is disabled on page 1
        expect(screen.getByTestId('search-prev')).toBeDisabled();

        // Next is enabled (lastPage = 3)
        const nextBtn = screen.getByTestId('search-next');
        expect(nextBtn).not.toBeDisabled();

        // Click Next — should request page=2
        fetcher.mockClear();
        fireEvent.click(nextBtn);

        await waitFor(() => {
            const searchCalls = fetcher.mock.calls.filter((args: unknown[]) =>
                String(args[0]).includes('/search/issues'),
            );
            expect(searchCalls.length).toBeGreaterThan(0);
            expect(String(searchCalls[0][0])).toContain('page=2');
        });
    });
});

describe('Sidebar saved views', () => {
    it('renders saved view rows and clicking one applies its definition to the search', async () => {
        const fetcher = vi.fn(async (url: string) => {
            if (String(url).includes('/saved-views')) {
                return new Response(
                    JSON.stringify({
                        data: [{
                            id: 'sv1',
                            name: 'High Priority View',
                            created_by: 'u1',
                            definition: { filter: { priority: 'high' }, sort: 'priority', view_type: 'list' },
                            created_at: '',
                            updated_at: '',
                        }],
                    }),
                    { status: 200 },
                );
            }
            if (String(url).includes('/search/issues')) {
                return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
            }
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        });
        vi.stubGlobal('fetch', fetcher);
        wrap(<SearchPage />);

        expect(await screen.findByText('High Priority View')).toBeInTheDocument();

        fetcher.mockClear();
        fireEvent.click(screen.getByText('High Priority View'));

        await waitFor(() => {
            const searchCalls = fetcher.mock.calls.filter((args: unknown[]) =>
                String(args[0]).includes('/search/issues'),
            );
            expect(searchCalls.length).toBeGreaterThan(0);
            // filter[priority]=high must be in the URL (URLSearchParams encodes [ as %5B, ] as %5D)
            expect(String(searchCalls[0][0])).toContain('filter%5Bpriority%5D=high');
            expect(String(searchCalls[0][0])).toContain('sort=priority');
        });
    });

    it('shows empty state when there are no saved views', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string) => {
                if (String(url).includes('/saved-views')) {
                    return new Response(JSON.stringify({ data: [] }), { status: 200 });
                }
                if (String(url).includes('/search/issues')) {
                    return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
                }
                return new Response(JSON.stringify({ data: [] }), { status: 200 });
            }),
        );
        wrap(<SearchPage />);
        expect(await screen.findByText(/no saved views/i)).toBeInTheDocument();
    });
});

describe('v2 look', () => {
    it('v2: a "Find anything" page title, a pill query field, and result rows whose hover is not blocked', async () => {
        wrap(<SearchPage />);
        expect(screen.getByRole('heading', { level: 1, name: 'Find anything' })).toBeInTheDocument();
        expect(screen.getByLabelText('Search issues').parentElement!.style.borderRadius).toBe('var(--radius-pill)');
        const row = (await screen.findAllByTestId('search-row'))[0];
        expect(row.className).toContain('hover:bg-hover');
        expect(row.style.background).toBe('');
    });

    it('v2: the match highlight is the yellow highlighter, and the pager is v2 Buttons', async () => {
        wrap(<SearchPage />);
        await screen.findByText('Fix login bug');
        fireEvent.change(screen.getByLabelText(/search/i), { target: { value: 'login' } });
        const hl = await screen.findByTestId('hl');
        expect(hl.style.background).toBe('var(--hi)');
        expect(hl.style.color).toBe('var(--on-hi)'); // ink on yellow in both themes
        expect(screen.getByTestId('search-next').className).toContain('border-border2');
    });

    it('v2: Save is the ink Button', () => {
        wrap(<SearchPage />);
        fireEvent.click(screen.getByRole('button', { name: /save this view/i }));
        expect(screen.getByRole('button', { name: /^save$/i }).className).toContain('bg-fg');
    });

    it('G3a: the query pill has an ink border at rest, as the design (well past 3:1), with the hard shadow', () => {
        wrap(<SearchPage />);
        const pill = screen.getByLabelText('Search issues').parentElement!;
        const classes = pill.className.split(' ');
        expect(classes).toContain('border-fg');
        expect(classes).not.toContain('border-border2');
        expect(pill.style.borderWidth).toBe('2px');
        expect(pill.style.boxShadow).toBe('var(--pop-shadow)');
    });
});

describe('G3b: result rows are reachable by keyboard', () => {
    it('each title is the row\'s link — Enter opens the issue', async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter initialEntries={['/search']}>
                    <Routes>
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/issues/:id" element={<div>issue page</div>} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>,
        );
        const link = await screen.findByRole('link', { name: 'Fix login bug' });
        expect(link).toHaveAttribute('href', '/issues/i1');
        expect(screen.getByTestId('search-row').className).toContain('has-[.row-primary:focus-visible]:outline-2');
        link.focus();
        await userEvent.keyboard('{Enter}');
        expect(await screen.findByText('issue page')).toBeInTheDocument();
    });

    it('the save-view name field is named', () => {
        wrap(<SearchPage />);
        fireEvent.click(screen.getByRole('button', { name: /save this view/i }));
        expect(screen.getByRole('textbox', { name: 'View name' })).toBeInTheDocument();
    });

    it('the saved views rail is a named landmark', () => {
        wrap(<SearchPage />);
        expect(screen.getByRole('complementary', { name: 'Saved views' })).toBeInTheDocument();
    });

    it('a modified click on a result link is left to the browser (new tab), not to the row', async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter initialEntries={['/search']}>
                    <Routes>
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/issues/:id" element={<div>issue page</div>} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>,
        );
        const link = await screen.findByRole('link', { name: 'Fix login bug' });
        // jsdom cannot open a tab; stop its default hyperlink follow so the test checks only the row.
        link.addEventListener('click', (e) => e.preventDefault());
        fireEvent.click(link, { metaKey: true });
        expect(screen.queryByText('issue page')).toBeNull();
    });
});

describe('G3c: a failed search', () => {
    it("G3c: a failed results load shows a retryable alert, not the empty state", async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ message: 'boom' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }));
        wrap(<SearchPage />);
        expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load results.");
        expect(screen.queryByText(/Nothing matches/i)).toBeNull();
    });
});

describe('G3c: final-fix wave', () => {
    it('G3c: a failed saved-views load says so instead of "No saved views"', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (String(url).includes('/saved-views')) return new Response(JSON.stringify({ message: 'boom' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1 } }), { status: 200 });
        }));
        wrap(<SearchPage />);
        expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load saved views.");
        expect(screen.queryByText('No saved views')).toBeNull();
    });

    it('G3c: the pager stays mounted (and focused) while the next page loads', async () => {
        let release: () => void = () => {};
        const gate = new Promise<void>((r) => { release = r; });
        const row = { id: 'i1', title: 'Fix login bug', status: 'todo', priority: 'high', team_id: 't1', project_id: null, assignee_id: null, created_by: 'u', archived_at: null, created_at: '', updated_at: '', labels: [] };
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (String(url).includes('/search/issues')) {
                if (String(url).includes('page=2')) await gate;
                return new Response(JSON.stringify({ data: [row], meta: { current_page: String(url).includes('page=2') ? 2 : 1, last_page: 3 } }), { status: 200 });
            }
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }));
        wrap(<SearchPage />);
        const next = await screen.findByTestId('search-next');
        next.focus();
        fireEvent.click(next);
        await waitFor(() => expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]).includes('page=2'))).toBe(true));
        expect(screen.getByTestId('search-next')).toBe(next);
        expect(document.activeElement).toBe(next);
        release();
        await screen.findByText(/Page 2 of 3/);
    });
});

describe('P7-A: the reference column', () => {
    it('is wide enough for PRZ- and 6 characters (76px, like the list row)', async () => {
        wrap(<SearchPage />);
        const row = (await screen.findAllByTestId('search-row'))[0];
        const ref = Array.from(row.querySelectorAll('span')).find((s) => s.textContent === 'PRZ-I1');
        expect(ref?.style.width).toBe('76px');
    });
});

describe('the Search design', () => {
    const issue = { id: 'i1', title: 'Fix login bug', status: 'todo', priority: 'high', team_id: 't1', project_id: 'p1', assignee_id: null, created_by: 'u', archived_at: null, created_at: '', updated_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString() };
    function serve(issues: unknown[], meta: Record<string, number>) {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ data: issues, meta }), { status: 200 });
            if (String(url).includes('/projects')) return new Response(JSON.stringify({ data: [{ id: 'p1', name: 'Unified Inbox', color: '#3f74d6' }] }), { status: 200 });
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }));
    }

    it('the bar says where you are: Issues / Advanced search', () => {
        wrap(<SearchPage />);
        const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
        expect(crumbs).toHaveTextContent('Issues/Advanced search');
        expect(screen.getByRole('link', { name: 'Issues' })).toHaveAttribute('href', '/issues');
    });

    it('counts every result, not only this page', async () => {
        serve([issue], { current_page: 1, last_page: 3, total: 41 });
        wrap(<SearchPage />);
        expect(await screen.findByTestId('search-count')).toHaveTextContent('41 results');
    });

    it('says "1 result" for one', async () => {
        serve([issue], { current_page: 1, last_page: 1, total: 1 });
        wrap(<SearchPage />);
        expect(await screen.findByTestId('search-count')).toHaveTextContent(/^1 result$/);
    });

    it('a row shows its project and how long ago it changed', async () => {
        serve([issue], { current_page: 1, last_page: 1, total: 1 });
        wrap(<SearchPage />);
        const row = await screen.findByTestId('search-row');
        await waitFor(() => expect(row).toHaveTextContent('Unified Inbox'));
        expect(screen.getByTestId('search-updated')).toHaveTextContent(/^3h$/);
    });

    it('nothing found: "Clear all filters" empties the query and the filters', async () => {
        serve([], { current_page: 1, last_page: 1, total: 0 });
        wrap(<SearchPage />);
        const field = screen.getByLabelText('Search issues') as HTMLInputElement;
        fireEvent.change(field, { target: { value: 'zzz' } });
        expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
        expect(field.value).toBe('');
    });

    it('"Clear all" in the filter row shows for a typed query alone, and clears it', async () => {
        wrap(<SearchPage />);
        expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
        const field = screen.getByLabelText('Search issues') as HTMLInputElement;
        fireEvent.change(field, { target: { value: 'login' } });
        fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
        expect(field.value).toBe('');
    });

    it('"Save this view" is the ink button at the end of the results line', () => {
        wrap(<SearchPage />);
        const save = screen.getByRole('button', { name: /save this view/i });
        expect(save.className).toContain('bg-fg');
        expect(save.style.marginLeft).toBe('auto');
    });
});
