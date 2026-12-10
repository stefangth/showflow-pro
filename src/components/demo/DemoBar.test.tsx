import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { render, screen } from '@/test/renderWithProviders';
import { DemoBadge } from '@/components/demo/DemoBadge';
import { DemoBar } from '@/components/demo/DemoBar';
import { DemoOutbox } from '@/components/demo/DemoOutbox';
import type { CapturedSend } from '@/data/demo';
import { DEMO_SHOW_SEND_EVENT } from '@/lib/demo/events';
import { DEMO_STALE_SENTINEL } from '@/lib/demo/staleness';
import i18n from '@/i18n';

// renderWithProviders supplies a DemoProvider whose currentOrg.is_demo is controllable
// via the `authOverrides` option (a test-only AuthContext.Provider mounted underneath it).
describe('DemoBadge', () => {
  it('shows DEMO inside a demo org', () => {
    render(<DemoBadge />, { authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } } });
    expect(screen.getByText('DEMO')).toBeInTheDocument();
  });

  it('renders nothing outside a demo org', () => {
    const { container } = render(<DemoBadge />, {
      authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: false, org_kind: "production", org_kind_set_at: null } },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing with no active org', () => {
    const { container } = render(<DemoBadge />, { authOverrides: { currentOrg: null } });
    expect(container).toBeEmptyDOMElement();
  });
});

// DemoContext wires DemoBar's Reset button to useResetDemo() (src/hooks/useDemo.ts), which
// binds the REAL supabase singleton — a real click would attempt a network call. Mock the
// mutation hook itself (not the whole DemoContext, which is exercised for real everywhere
// else in this file) so `reset()` is observable as a plain spy without a network dependency.
// useCapturedSends binds the same real singleton for DemoOutbox, so it is mocked the same
// way — seeded rows come from `capturedSends`, mutated per-test.
// Same rationale extends to `useDemoState`/`useUpdateDemoState`: the scene selector and sim
// clock chip read `demoState` (current_scene_id/sim_now), and the scene selector writes through
// `useUpdateDemoState`'s mutate — mocking just those two hooks keeps DemoContext itself real
// (goToScene runs for real, computing the patch) while stubbing out the network-bound
// query/mutation. The clock itself only moves through the `run_clock_to_1700` cue.
const resetMutate = vi.fn();
const updateDemoStateMutate = vi.fn();
let capturedSends: CapturedSend[] = [];
const refetchSends = vi.fn(async () => ({ data: capturedSends }));
let demoStateData: { current_scene_id: string | null; sim_now: string | null; seeded_on?: string } | undefined;
vi.mock('@/hooks/useDemo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useDemo')>();
  return {
    ...actual,
    useResetDemo: () => ({ mutate: resetMutate, isPending: false }),
    useCapturedSends: () => ({ data: capturedSends, isLoading: false, refetch: refetchSends }),
    useDemoState: () => ({ data: demoStateData }),
    useUpdateDemoState: () => ({ mutate: updateDemoStateMutate, isPending: false }),
  };
});

const DEMO_ORG = { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } as const;

describe('DemoBar', () => {
  beforeEach(() => {
    demoStateData = undefined;
    updateDemoStateMutate.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the demo mode indicator inside a demo org', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } } });
    expect(screen.getByText('Demo mode')).toBeInTheDocument();
  });

  it('renders nothing outside a demo org', () => {
    const { container } = render(<DemoBar />, {
      authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: false, org_kind: "production", org_kind_set_at: null } },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for a non-admin member of a demo org', () => {
    // The role switcher flips effectiveHasRole client-side, so a non-admin must not
    // see the bar and grant themselves an admin view (gated on the real role).
    const { container } = render(<DemoBar />, {
      authOverrides: { roles: ['producer'], currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('clicking a role button switches the active viewAsRole via setViewAsRole', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } } });

    const producerButton = screen.getByRole('button', { name: 'Production Team' });
    expect(producerButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(producerButton);
    expect(producerButton).toHaveAttribute('aria-pressed', 'true');

    // Clicking the already-active role again clears the simulation (toggle off).
    fireEvent.click(producerButton);
    expect(producerButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('reset triggers the reset action only after confirming', () => {
    resetMutate.mockClear();
    render(<DemoBar />, { authOverrides: { currentOrg: { id: 'o', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } } });

    // The bar's Reset button opens a confirmation dialog; nothing fires yet.
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(resetMutate).not.toHaveBeenCalled();

    // Confirming in the dialog runs the reset.
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));

    expect(resetMutate).toHaveBeenCalledTimes(1);
    // The Reset button is a new-prospect restart, so it also clears scene/clock/label.
    expect(resetMutate).toHaveBeenCalledWith({ orgId: 'o', volume: 'full', resetState: true }, expect.any(Object));
  });

  it('picking a scene from the selector calls goToScene with that scene id', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    fireEvent.click(screen.getByRole('combobox', { name: 'Scene' }));
    fireEvent.click(screen.getByRole('option', { name: /work the dates board/i }));

    expect(updateDemoStateMutate).toHaveBeenCalledWith({
      orgId: 'o',
      patch: { current_scene_id: 'build-routing' },
    });
  });

  it('has no advance clock buttons', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    expect(screen.queryByRole('button', { name: '+10m' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+1d' })).not.toBeInTheDocument();
  });

  it('shows the sim clock in Berlin time when sim_now is set', () => {
    // 15:00 UTC in late November is 16:00 in Berlin.
    demoStateData = { current_scene_id: null, sim_now: '2026-11-30T15:00:00.000Z' };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    expect(screen.getByText('16:00')).toBeInTheDocument();
  });

  it('hides the sim clock when it has not been set', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    expect(screen.queryByText('now')).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d{2}:\d{2}$/)).not.toBeInTheDocument();
  });

  it('shows the stale warning when the seed is 3 days old', () => {
    demoStateData = { current_scene_id: null, sim_now: null, seeded_on: '2026-11-27' };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Demo dates start 27/11/2026. Reset to move them to today.');
  });

  it('shows the stale warning when the seed is from yesterday', () => {
    demoStateData = { current_scene_id: null, sim_now: null, seeded_on: '2026-11-29' };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    expect(screen.getByRole('alert')).toHaveTextContent('Demo dates start 29/11/2026.');
  });

  it('says an earlier version seeded the demo when seeded_on is the sentinel', () => {
    demoStateData = { current_scene_id: null, sim_now: null, seeded_on: DEMO_STALE_SENTINEL };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This demo was seeded by an earlier version. Reset to start fresh.');
    expect(alert).not.toHaveTextContent('2000');
  });

  it('says the same in German when seeded_on is the sentinel', async () => {
    // The LanguageProvider applies the stored preference on mount, so store German too.
    localStorage.setItem('showflow.lang.v1', 'de');
    await i18n.changeLanguage('de');
    try {
      demoStateData = { current_scene_id: null, sim_now: null, seeded_on: DEMO_STALE_SENTINEL };
      render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Diese Demo stammt aus einer älteren Version. Setz sie zurück, um neu zu starten.',
      );
    } finally {
      localStorage.removeItem('showflow.lang.v1');
      await i18n.changeLanguage('en');
    }
  });

  it('does not show the stale warning on the seed day', () => {
    demoStateData = { current_scene_id: null, sim_now: null, seeded_on: '2026-11-30' };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('the stale warning Reset opens the same confirm dialog', () => {
    resetMutate.mockClear();
    demoStateData = { current_scene_id: null, sim_now: null, seeded_on: '2026-11-27' };
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Reset' }));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));

    expect(resetMutate).toHaveBeenCalledTimes(1);
  });

  it('the Reset dialog says dates move to today and what is kept', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    const dialog = screen.getByRole('alertdialog');

    expect(dialog).toHaveTextContent('seeds a fresh season starting today');
    expect(dialog).toHaveTextContent('The script goes back to scene 1.');
    expect(dialog).toHaveTextContent('Sandbox links you already shared keep working.');
  });

  it('hide button calls hideBar and unmounts the bar', () => {
    render(<DemoBar />, { authOverrides: { currentOrg: DEMO_ORG } });

    fireEvent.click(screen.getByRole('button', { name: /hide demo bar/i }));

    expect(screen.queryByText('Demo mode')).not.toBeInTheDocument();
  });

  it('exit button clears the view-as role and hides the bar', () => {
    const setViewAsRole = vi.fn();
    const setViewAsUser = vi.fn();
    render(<DemoBar />, {
      authOverrides: { currentOrg: DEMO_ORG, viewAsRole: 'producer', setViewAsRole, setViewAsUser },
    });

    fireEvent.click(screen.getByRole('button', { name: /exit demo view/i }));

    expect(setViewAsRole).toHaveBeenCalledWith(null);
    expect(setViewAsUser).toHaveBeenCalledWith(null);
    expect(screen.queryByText('Demo mode')).not.toBeInTheDocument();
  });
});

const SEND: CapturedSend = {
  id: 'c9',
  org_id: 'o',
  kind: 'pdf',
  to_label: 'mara@demo.invalid',
  subject: 'Your contract HO-2026-0042',
  preview_html: '<p>Hello Mara</p><script>window.parent.hacked = true</script>',
  storage_path: null,
  created_at: '2026-11-30T09:59:00.000Z',
};

describe('DemoOutbox', () => {
  beforeEach(() => {
    try { sessionStorage.clear(); } catch { /* storage unavailable */ }
    refetchSends.mockClear();
  });

  it('outbox count shows 1 after a send arrives and clears when opened', () => {
    capturedSends = [];
    const { rerender } = render(<DemoOutbox />, { authOverrides: { currentOrg: DEMO_ORG } });
    const button = () => screen.getByRole('button', { name: /outbox/i });
    expect(within(button()).queryByText('1')).not.toBeInTheDocument();

    capturedSends = [SEND];
    rerender(<DemoOutbox />);
    expect(within(button()).getByText('1')).toBeInTheDocument();

    fireEvent.click(button());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(within(button()).queryByText('1')).not.toBeInTheDocument();
  });

  it('outbox row opens its preview in a sandboxed iframe', () => {
    capturedSends = [SEND];
    render(<DemoOutbox />, { authOverrides: { currentOrg: DEMO_ORG } });

    fireEvent.click(screen.getByRole('button', { name: /outbox/i }));
    fireEvent.click(screen.getByRole('button', { name: /Your contract HO-2026-0042/ }));

    const frame = screen.getByTitle('Your contract HO-2026-0042');
    expect(frame.tagName).toBe('IFRAME');
    // No scripts, no same origin: captured HTML can never run in the app. Popups only,
    // so the email's buttons can open the contract in a new tab.
    const sandbox = frame.getAttribute('sandbox')!.split(' ');
    expect(sandbox).not.toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-same-origin');
    expect(sandbox).toContain('allow-popups');
    expect(frame.getAttribute('srcdoc')).toContain('Hello Mara');
    expect(frame.getAttribute('srcdoc')).toContain('<base target="_blank">');
  });

  it('opens the newest captured email when the rail asks for it', async () => {
    capturedSends = [SEND, { ...SEND, id: 'c1', subject: 'Older', created_at: '2026-11-30T08:00:00.000Z' }];
    render(<DemoOutbox />, { authOverrides: { currentOrg: DEMO_ORG } });

    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_SHOW_SEND_EVENT));
    });

    await waitFor(() => expect(screen.getByTitle('Your contract HO-2026-0042')).toBeInTheDocument());
    expect(refetchSends).toHaveBeenCalled();
  });

  it('opens the send for the issued order even when a newer send is for another order', async () => {
    capturedSends = [
      { ...SEND, id: 'c2', subject: 'Your contract HO-2026-0043', preview_html: '<p>Hello Jonas</p>', created_at: '2026-11-30T09:59:30.000Z' },
      SEND,
    ];
    render(<DemoOutbox />, { authOverrides: { currentOrg: DEMO_ORG } });

    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_SHOW_SEND_EVENT, { detail: { orderNo: 'HO-2026-0042' } }));
    });

    await waitFor(() => expect(screen.getByTitle('Your contract HO-2026-0042')).toBeInTheDocument());
    expect(screen.queryByTitle('Your contract HO-2026-0043')).not.toBeInTheDocument();
  });

  it('falls back to the newest send when no subject names the order', async () => {
    capturedSends = [
      { ...SEND, id: 'c2', subject: 'Your contract HO-2026-0043', preview_html: '<p>Hello Jonas</p>', created_at: '2026-11-30T09:59:30.000Z' },
      SEND,
    ];
    render(<DemoOutbox />, { authOverrides: { currentOrg: DEMO_ORG } });

    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_SHOW_SEND_EVENT, { detail: { orderNo: 'HO-2026-9999' } }));
    });

    await waitFor(() => expect(screen.getByTitle('Your contract HO-2026-0043')).toBeInTheDocument());
  });

  it('lists captured sends after opening the dialog', async () => {
    capturedSends = [
      {
        id: 'c1',
        org_id: 'o1',
        kind: 'email',
        to_label: 'a@demo.invalid',
        subject: 'Offer sent',
        preview_html: null,
        storage_path: null,
        created_at: '2026-08-16T00:00:00.000Z',
      },
    ];
    render(<DemoOutbox />, {
      authOverrides: { currentOrg: { id: 'o1', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } },
    });

    fireEvent.click(screen.getByRole('button', { name: /outbox/i }));

    expect(await screen.findByText('Offer sent')).toBeInTheDocument();
  });

  it('shows the empty state with no captured sends', () => {
    capturedSends = [];
    render(<DemoOutbox />, {
      authOverrides: { currentOrg: { id: 'o1', name: 'n', slug: 's', status: 'active', is_demo: true, org_kind: "production", org_kind_set_at: null } },
    });

    fireEvent.click(screen.getByRole('button', { name: /outbox/i }));

    expect(screen.getByText(/nothing sent yet/i)).toBeInTheDocument();
  });
});
