import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentChoices } from '@/features/consent/ConsentContext';
import {
  applyConsent,
  bootstrapAnalytics,
  captureException,
  capturePageview,
  isTokenRoute,
  readAnalyticsConfig,
  redactCaptureResult,
  redactTokenUrl,
  resetAnalyticsForTests,
  type AnalyticsClient,
  type AnalyticsConfig,
} from './posthog';

function makeClient() {
  const client: AnalyticsClient = {
    init: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    reset: vi.fn(),
    set_config: vi.fn(),
    startSessionRecording: vi.fn(),
    stopSessionRecording: vi.fn(),
    captureException: vi.fn(),
    capture: vi.fn(),
  };
  return client;
}

const HOST = 'https://eu.i.posthog.com';
const configured: AnalyticsConfig = { key: 'phc_test', host: HOST };

const choices = (over: Partial<ConsentChoices> = {}): ConsentChoices => ({
  analytics: false,
  sessionReplay: false,
  errorTracking: false,
  ...over,
});

describe('readAnalyticsConfig', () => {
  it('reads the key and defaults the host to EU cloud', () => {
    const cfg = readAnalyticsConfig({ VITE_POSTHOG_KEY: 'phc_abc' });
    expect(cfg).toEqual({ key: 'phc_abc', host: HOST });
  });

  it('honours an explicit host override', () => {
    const cfg = readAnalyticsConfig({
      VITE_POSTHOG_KEY: 'phc_abc',
      VITE_POSTHOG_HOST: 'https://ph.example.com',
    });
    expect(cfg.host).toBe('https://ph.example.com');
  });

  it('leaves the key undefined when unset', () => {
    expect(readAnalyticsConfig({}).key).toBeUndefined();
  });
});

describe('applyConsent', () => {
  beforeEach(() => resetAnalyticsForTests());

  it('does nothing when PostHog is not configured (no key)', () => {
    const client = makeClient();
    applyConsent(client, { key: undefined, host: HOST }, choices({ analytics: true }));
    expect(client.init).not.toHaveBeenCalled();
    expect(client.opt_in_capturing).not.toHaveBeenCalled();
  });

  it('does not initialize while nothing is consented', () => {
    const client = makeClient();
    applyConsent(client, configured, choices());
    expect(client.init).not.toHaveBeenCalled();
    expect(client.opt_out_capturing).not.toHaveBeenCalled();
  });

  it('initializes opted-out-by-default with recording disabled when analytics is granted', () => {
    const client = makeClient();
    applyConsent(client, configured, choices({ analytics: true }));

    expect(client.init).toHaveBeenCalledTimes(1);
    const [key, opts] = (client.init as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(key).toBe('phc_test');
    expect(opts).toMatchObject({
      api_host: HOST,
      autocapture: true,
      capture_pageview: false,
      capture_exceptions: false,
      mask_all_text: true,
      mask_all_element_attributes: true,
      disable_session_recording: true,
      opt_out_capturing_by_default: true,
    });
    expect(client.opt_in_capturing).toHaveBeenCalledTimes(1);
    expect(client.stopSessionRecording).toHaveBeenCalled();
    expect(client.startSessionRecording).not.toHaveBeenCalled();
  });

  it('starts session recording only when analytics AND sessionReplay are on', () => {
    const client = makeClient();
    applyConsent(client, configured, choices({ analytics: true, sessionReplay: true }));
    expect(client.startSessionRecording).toHaveBeenCalledTimes(1);
    expect(client.stopSessionRecording).not.toHaveBeenCalled();
  });

  it('captures exceptions for error-tracking-only consent without pageviews or autocapture', () => {
    const client = makeClient();
    applyConsent(client, configured, choices({ errorTracking: true }));

    const [, opts] = (client.init as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(opts).toMatchObject({ autocapture: false, capture_pageview: false, capture_exceptions: true });
    expect(client.opt_in_capturing).toHaveBeenCalledTimes(1);
    expect(client.startSessionRecording).not.toHaveBeenCalled();
  });

  it('initializes once, then reconfigures on subsequent consent changes (no re-init)', () => {
    const client = makeClient();
    applyConsent(client, configured, choices({ analytics: true }));
    applyConsent(client, configured, choices({ analytics: true, sessionReplay: true, errorTracking: true }));

    expect(client.init).toHaveBeenCalledTimes(1);
    expect(client.set_config).toHaveBeenLastCalledWith({
      autocapture: true,
      capture_pageview: false,
      capture_exceptions: true,
      mask_all_text: true,
      mask_all_element_attributes: true,
    });
    expect(client.startSessionRecording).toHaveBeenCalled();
  });

  it('opts out and resets identity when all consent is withdrawn after being active', () => {
    const client = makeClient();
    applyConsent(client, configured, choices({ analytics: true, sessionReplay: true }));
    (client.opt_out_capturing as ReturnType<typeof vi.fn>).mockClear();

    applyConsent(client, configured, choices());

    expect(client.opt_out_capturing).toHaveBeenCalledTimes(1);
    expect(client.reset).toHaveBeenCalledTimes(1);
    expect(client.stopSessionRecording).toHaveBeenCalled();
    expect(client.init).toHaveBeenCalledTimes(1);
  });

  it('captures explicit exceptions only after error-tracking consent initialized PostHog', () => {
    const client = makeClient();
    const error = new Error('boom');

    expect(captureException(client, choices({ errorTracking: true }), error)).toBe(false);

    applyConsent(client, configured, choices({ errorTracking: true }));
    expect(captureException(client, choices(), error)).toBe(false);

    expect(captureException(client, choices({ errorTracking: true }), error, { componentStack: 'at Test' })).toBe(true);
    expect(client.captureException).toHaveBeenCalledWith(error, { componentStack: 'at Test' });
  });

  it('captures manual pageviews only after analytics consent is active', () => {
    const client = makeClient();

    expect(capturePageview(client, choices({ analytics: true }))).toBe(false);

    applyConsent(client, configured, choices({ errorTracking: true }));
    expect(capturePageview(client, choices({ errorTracking: true }))).toBe(false);

    applyConsent(client, configured, choices({ analytics: true, errorTracking: true }));
    expect(capturePageview(client, choices({ analytics: true, errorTracking: true }))).toBe(true);
    expect(client.capture).toHaveBeenCalledWith('$pageview');

    applyConsent(client, configured, choices({ errorTracking: true }));
    expect(capturePageview(client, choices({ errorTracking: true }))).toBe(false);
  });
});

describe('bootstrapAnalytics', () => {
  beforeEach(() => resetAnalyticsForTests());

  it('initializes synchronously from a previously persisted consent decision', () => {
    const client = makeClient();

    bootstrapAnalytics(client, configured, {
      hasDecided: true,
      choices: choices({ errorTracking: true }),
    });

    expect(client.init).toHaveBeenCalledTimes(1);
    expect(client.opt_in_capturing).toHaveBeenCalledTimes(1);
  });

  it('does not initialize from an undecided or absent stored value', () => {
    const client = makeClient();

    bootstrapAnalytics(client, configured, { hasDecided: false, choices: choices({ errorTracking: true }) });
    bootstrapAnalytics(client, configured, null);

    expect(client.init).not.toHaveBeenCalled();
  });
});

describe('redactTokenUrl', () => {
  it('replaces a run of show share token in a full URL', () => {
    expect(redactTokenUrl('https://app.example.com/run-of-show/share/abc123?x=1#h')).toBe(
      'https://app.example.com/run-of-show/share/:token?x=1#h',
    );
  });

  it('replaces a sandbox token in a bare pathname', () => {
    expect(redactTokenUrl('/sandbox/s3cr3t')).toBe('/sandbox/:token');
  });

  it('leaves unrelated URLs untouched, including the authenticated run of show editor', () => {
    expect(redactTokenUrl('/run-of-show/1234-uuid')).toBe('/run-of-show/1234-uuid');
    expect(redactTokenUrl('https://app.example.com/today')).toBe('https://app.example.com/today');
  });
});

describe('isTokenRoute', () => {
  it('matches the share and sandbox routes only', () => {
    expect(isTokenRoute('/run-of-show/share/abc')).toBe(true);
    expect(isTokenRoute('/sandbox/abc')).toBe(true);
    expect(isTokenRoute('/run-of-show/abc')).toBe(false);
    expect(isTokenRoute('/today')).toBe(false);
  });
});

describe('redactCaptureResult', () => {
  it('scrubs every URL-bearing property, including person properties', () => {
    const out = redactCaptureResult({
      uuid: 'u',
      event: '$pageview',
      properties: {
        $current_url: 'https://app.example.com/run-of-show/share/tok1',
        $pathname: '/run-of-show/share/tok1',
        $referrer: 'https://app.example.com/sandbox/tok2',
        $initial_current_url: 'https://app.example.com/sandbox/tok2',
        $initial_pathname: '/sandbox/tok2',
        $prev_pageview_pathname: '/run-of-show/share/tok1',
        $host: 'app.example.com',
        count: 3,
      },
      $set: { $current_url: 'https://app.example.com/run-of-show/share/tok1' },
      $set_once: {
        $initial_current_url: 'https://app.example.com/sandbox/tok2',
        $initial_pathname: '/sandbox/tok2',
      },
    });

    expect(JSON.stringify(out)).not.toMatch(/tok1|tok2/);
    expect(out?.properties.$pathname).toBe('/run-of-show/share/:token');
    expect(out?.properties.$initial_pathname).toBe('/sandbox/:token');
    expect(out?.properties.$host).toBe('app.example.com');
    expect(out?.properties.count).toBe(3);
  });

  it('passes a null (dropped) event through', () => {
    expect(redactCaptureResult(null)).toBeNull();
  });

  it('is installed as the before_send hook at init', () => {
    resetAnalyticsForTests();
    const client = makeClient();
    applyConsent(client, configured, choices({ analytics: true }));
    const [, opts] = (client.init as ReturnType<typeof vi.fn>).mock.calls[0];
    const hook = opts.before_send as (cr: unknown) => { properties: Record<string, unknown> } | null;
    const out = hook({ uuid: 'u', event: '$pageview', properties: { $pathname: '/sandbox/tok3' } });
    expect(out?.properties.$pathname).toBe('/sandbox/:token');
  });

  it('scrubs nested exception data and mixed-case routes', () => {
    const out = redactCaptureResult(
      {
        uuid: 'u',
        event: '$exception',
        properties: {
          $exception_list: [
            {
              value: 'GET https://app.example.com/Run-Of-Show/Share/tok4 failed',
              stacktrace: { frames: [{ filename: 'https://app.example.com/SANDBOX/tok5' }] },
            },
          ],
        },
      },
      '/dashboard',
    );
    expect(JSON.stringify(out)).not.toMatch(/tok4|tok5/);
  });

  it('drops session replay chunks while a token route is open', () => {
    const snapshot = { uuid: 'u', event: '$snapshot', properties: { $snapshot_data: [] } };
    expect(redactCaptureResult(snapshot, '/run-of-show/share/tok6')).toBeNull();
    expect(redactCaptureResult(snapshot, '/dashboard')).not.toBeNull();
  });
});

describe('session recording on token routes', () => {
  beforeEach(() => resetAnalyticsForTests());

  it('does not record while a token route is open, and resumes elsewhere', () => {
    const client = makeClient();
    const all = choices({ analytics: true, sessionReplay: true });

    applyConsent(client, configured, all, '/run-of-show/share/abc');
    expect(client.startSessionRecording).not.toHaveBeenCalled();
    expect(client.stopSessionRecording).toHaveBeenCalledTimes(1);

    applyConsent(client, configured, all, '/today');
    expect(client.startSessionRecording).toHaveBeenCalledTimes(1);
  });

  it('bootstraps without recording when the page loads on a token route', () => {
    const client = makeClient();
    bootstrapAnalytics(
      client,
      configured,
      { hasDecided: true, choices: choices({ analytics: true, sessionReplay: true }) },
      '/sandbox/abc',
    );
    expect(client.startSessionRecording).not.toHaveBeenCalled();
  });
});
