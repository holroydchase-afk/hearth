// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME H4 (BBT-15), written first (red) by qa-tdd, Nov 30. Ported from ErrorBoundary.test.tsx and errorReport.test.tsx.
// Contract: ui/ErrorBoundary.tsx exports ErrorBoundary, a thin wrapper that renders Building Blocks' app-kit ErrorBoundary
// (imported from '@holroyd/building-blocks/app-kit') with
//   message = "Close Hearth and open it again. If it keeps happening, call <helper>."  (default helper: "the person who set it up for you")
//   onError = (safe, screen) => { recordProblem(safe, screen); onReport?.(errorReport(<safe>, screen)) }
// Props stay { children, helper?, onReport?, screen? }. BB hands over only a SafeError { name, code? }, so the report's
// kind and code must still come from it (a TypeError reports kind "TypeError", an API error its code).
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@holroyd/building-blocks/native';
import fs from 'fs';
import path from 'path';
import React from 'react';
import pkg from '../../../package.json';
import { clearProblems, problems, problemText } from '../../errors/problemLog';
import { FONT } from '../fonts';
import { ErrorBoundary } from '../ErrorBoundary';

const PRIVATE = ['Mia at the park', 'https://b2.example/k?sig=abc', 'jo@example.com', 'sig=abc', 'b2.example'];
function Bomb(): never {
  throw new Error(`Caption "${PRIVATE[0]}" failed at ${PRIVATE[1]} for ${PRIVATE[2]}`);
}
let boom = true;
function Flaky() {
  if (boom) throw new TypeError('relation "posts" does not exist');
  return null;
}
const wrap = (ui: React.ReactElement) => render(<ThemeProvider fonts={FONT}>{ui}</ThemeProvider>);
const prevDebug = process.env.EXPO_PUBLIC_HEARTH_DEBUG;
let warn: jest.SpyInstance;
beforeEach(() => {
  boom = true;
  clearProblems();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  process.env.EXPO_PUBLIC_HEARTH_DEBUG = prevDebug;
});

describe("BBT-15 Hearth's ErrorBoundary is a thin wrapper over BB's", () => {
  it('BBT-15 ui/ErrorBoundary.tsx extends nothing itself: it renders the BB app-kit ErrorBoundary and has no class of its own', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', 'ErrorBoundary.tsx'), 'utf8');
    expect(text).toMatch(/from '@holroyd\/building-blocks\/app-kit'/);
    expect(text).not.toMatch(/\bcomponentDidCatch\b|\bgetDerivedStateFromError\b|\bextends\s+Component\b/);
    expect(text).not.toMatch(/from '\.\/kit'/);
    expect(text.split('\n').length).toBeLessThan(45);
  });

  it('BBT-15 shows the same words: title, the Close Hearth sentence with the helper, and a Try again button that recovers', () => {
    wrap(
      <ErrorBoundary helper="Chase">
        <Flaky />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong.')).toBeTruthy();
    expect(screen.getByText('Close Hearth and open it again. If it keeps happening, call Chase.')).toBeTruthy();
    expect(screen.queryByText(/relation/)).toBeNull();
    boom = false;
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByText('Something went wrong.')).toBeNull();
  });

  it('BBT-15 with no helper it says "the person who set it up for you"', () => {
    wrap(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(
      screen.getByText('Close Hearth and open it again. If it keeps happening, call the person who set it up for you.'),
    ).toBeTruthy();
  });
});

describe('BBT-15 reports (BETA-OPS-1)', () => {
  it('BBT-15 a screen crash sends exactly 1 report with version, OS, screen and error type only', () => {
    const report = jest.fn(async () => {});
    wrap(
      <ErrorBoundary onReport={report} screen="photos">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(report).toHaveBeenCalledTimes(1);
    const sent = (report.mock.calls[0] as unknown[])[0];
    expect(sent).toEqual({
      appVersion: pkg.version,
      os: expect.stringMatching(/^(ios|android|web)( [0-9.]+)?$/),
      screen: 'photos',
      kind: 'Error',
    });
    for (const p of PRIVATE) expect(JSON.stringify(sent)).not.toContain(p);
  });

  it("BBT-15 the report keeps the error's type and API code (BB gives the wrapper only a SafeError)", () => {
    const report = jest.fn(async () => {});
    function Api(): never {
      throw Object.assign(new TypeError('x'), { code: 'P0002' });
    }
    wrap(
      <ErrorBoundary onReport={report} screen="viewer/[postId]">
        <Api />
      </ErrorBoundary>,
    );
    expect((report.mock.calls[0] as unknown[])[0]).toMatchObject({
      kind: 'TypeError',
      code: 'P0002',
      screen: 'viewer/[postId]',
    });
  });

  it('BBT-15 a screen name that is not safe reports as "unknown"; no screen reports as "app"', () => {
    const report = jest.fn(async () => {});
    wrap(
      <ErrorBoundary onReport={report} screen="Bad Screen!">
        <Bomb />
      </ErrorBoundary>,
    );
    expect((report.mock.calls[0] as unknown as [{ screen: string }])[0].screen).toBe('unknown');
    const r2 = jest.fn(async () => {});
    wrap(
      <ErrorBoundary onReport={r2}>
        <Bomb />
      </ErrorBoundary>,
    );
    expect((r2.mock.calls[0] as unknown as [{ screen: string }])[0].screen).toBe('app');
  });

  it('BBT-15 a reporter that rejects causes no second error', () => {
    wrap(
      <ErrorBoundary
        onReport={jest.fn(async () => {
          throw new Error('offline');
        })}
      >
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong.')).toBeTruthy();
  });

  it('BBT-15 a reporter that throws at once (not a promise) causes no second error', () => {
    wrap(
      <ErrorBoundary
        onReport={
          (() => {
            throw new Error('sync boom');
          }) as never
        }
      >
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong.')).toBeTruthy();
  });
});

describe('BBT-15 DBG-1 problem log and what is logged', () => {
  it('BBT-15 debug builds: a render error records one problem for the screen, with no message, caption, key or URL', () => {
    process.env.EXPO_PUBLIC_HEARTH_DEBUG = '1';
    wrap(
      <ErrorBoundary screen="photos">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(problems()).toHaveLength(1);
    expect(problems()[0]).toMatchObject({ where: 'photos' });
    for (const p of PRIVATE) expect(problemText(problems())).not.toContain(p);
  });

  it('BBT-15 release builds: nothing is recorded', () => {
    process.env.EXPO_PUBLIC_HEARTH_DEBUG = '0';
    wrap(
      <ErrorBoundary screen="photos">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(problems()).toEqual([]);
  });

  it('BBT-15 nothing written to the console holds the message, caption, key or URL', () => {
    process.env.EXPO_PUBLIC_HEARTH_DEBUG = '1';
    wrap(
      <ErrorBoundary screen="photos" onReport={async () => {}}>
        <Bomb />
      </ErrorBoundary>,
    );
    const logged = JSON.stringify(warn.mock.calls);
    for (const p of PRIVATE) expect(logged).not.toContain(p);
    expect(logged).toContain('Error'); // the type, nothing more
  });

  it('BBT-15 the app still ships no third-party analytics or crash SDK', () => {
    const deps = Object.keys({ ...pkg.dependencies, ...(pkg as { devDependencies?: object }).devDependencies });
    expect(
      deps.filter((d) =>
        /sentry|bugsnag|crashlytics|firebase|analytics|amplitude|mixpanel|segment|posthog|datadog|newrelic|appcenter|instabug|logrocket/i.test(
          d,
        ),
      ),
    ).toEqual([]);
  });
});
