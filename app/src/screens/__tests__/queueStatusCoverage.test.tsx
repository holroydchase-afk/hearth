// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-QUEUE: the upload queue's status card, state by state. What a person reads while photos send: waiting, sending,
// didn't send (Try again / Remove), offline then online, one vs many, phone vs web (Chrome) and Easy view.
// The app's context is stood in by a small mock so each state can be set exactly; the queue's own logic has its tests
// in src/upload/__tests__.
import { ThemeProvider } from '@holroyd/building-blocks/native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform } from 'react-native';
import type { Job, QueueItem } from '../../upload/queue';
import { QueueStatus } from '../QueueStatus';

type MockStore = { memoryOnly: (uri: string) => boolean } | null;
const mockState: {
  jobs: Job[];
  queue: { batchProgress: jest.Mock; retry: jest.Mock; remove: jest.Mock } | null;
  helper: string | null;
  uploadStore: MockStore;
} = { jobs: [], queue: null, helper: null, uploadStore: null };

jest.mock('../../state/AppContext', () => ({
  useApp: () => ({ queue: mockState.queue, helper: mockState.helper, deps: { uploadStore: mockState.uploadStore } }),
  useJobs: () => mockState.jobs,
}));

const KEEP_OPEN = 'Keep Chrome open until this is sent. Closing Chrome now would stop it.';
const WAIT_SAVED = "We'll keep trying. You can close Chrome. It will finish when you open Hearth again.";
const WAIT_MEMORY = "We'll keep trying while Chrome stays open. Closing Chrome now would stop it.";
const WAIT_MEMORY_SHORT = "We'll keep trying while Chrome stays open.";
const WAIT_PHONE = "We'll keep trying. You can close Hearth; it will finish when you open it again.";
const GONE = "This photo is no longer on this phone, so we can't send it. Go to Share to pick it again.";

const os = Platform.OS;
function setOS(v: string) {
  Object.defineProperty(Platform, 'OS', { get: () => v, configurable: true });
}

function item(uri = 'file:///pick/1.jpg'): QueueItem {
  return { uri, kind: 'photo' };
}

function job(p: Partial<Job> & { id: string }): Job {
  return {
    userId: 'u1',
    clientId: `c-${p.id}`,
    meta: { space: 's1', caption: null, circleIds: ['g1'] },
    items: [item()],
    state: 'uploading',
    attempts: 0,
    restarts: 0,
    progress: { done: 0, total: 1 },
    createdAt: 1,
    ...p,
  } as Job;
}

function queueMock(progress: Record<string, { done: number; total: number }> = {}) {
  return {
    batchProgress: jest.fn((b: string) => progress[b] ?? { done: 0, total: 0 }),
    retry: jest.fn(),
    remove: jest.fn(),
  };
}

beforeEach(() => {
  setOS('ios');
  mockState.jobs = [];
  mockState.queue = queueMock();
  mockState.helper = null;
  mockState.uploadStore = null;
});

afterAll(() => {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
});

describe('QueueStatus: nothing to show', () => {
  it('COV-QUEUE-1 no queue yet (signed out or loading): nothing is drawn', () => {
    mockState.queue = null;
    mockState.jobs = [job({ id: 'j1' })];
    render(<QueueStatus />);
    expect(screen.toJSON()).toBeNull();
  });

  it('COV-QUEUE-2 empty queue: nothing is drawn', () => {
    render(<QueueStatus />);
    expect(screen.toJSON()).toBeNull();
  });

  it('COV-QUEUE-3 only sent posts left: nothing is drawn', () => {
    mockState.jobs = [job({ id: 'j1', state: 'published' }), job({ id: 'j2', state: 'published' })];
    render(<QueueStatus />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('QueueStatus: one post, phone', () => {
  it('COV-QUEUE-4 sending one photo, no note: "1 photo: Sending…", no buttons', () => {
    mockState.jobs = [job({ id: 'j1', state: 'uploading', progress: { done: 0, total: 1 } })];
    render(<QueueStatus />);
    expect(screen.getByText('1 photo: Sending…')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(WAIT_PHONE)).toBeNull();
  });

  it('COV-QUEUE-5 sending three photos: plural words and a count that never says 0', () => {
    mockState.jobs = [job({ id: 'j1', items: [item('a'), item('b'), item('c')], progress: { done: 0, total: 3 } })];
    render(<QueueStatus />);
    expect(screen.getByText('3 photos: Sending 1 of 3…')).toBeTruthy();
  });

  it('COV-QUEUE-6 a note is named in quotes instead of a count; getting ready and almost done', () => {
    mockState.jobs = [
      job({ id: 'j1', state: 'draft', meta: { space: 's1', caption: 'First snow!', circleIds: [] } }),
      job({ id: 'j2', state: 'finalizing', meta: { space: 's1', caption: 'Pumpkins', circleIds: [] } }),
    ];
    render(<QueueStatus />);
    expect(screen.getByText('"First snow!": Getting ready…')).toBeTruthy();
    expect(screen.getByText('"Pumpkins": Almost done…')).toBeTruthy();
  });

  it('COV-QUEUE-7 waiting (offline): "Waiting to send" plus the phone line, no Try again', () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', errorCode: 'NETWORK' })];
    render(<QueueStatus />);
    expect(screen.getByText('1 photo: Waiting to send')).toBeTruthy();
    expect(screen.getByText(WAIT_PHONE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again to send this' })).toBeNull();
  });

  it('COV-QUEUE-8 offline then online: the waiting line goes away once it sends again', () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', errorCode: 'NETWORK' })];
    render(<QueueStatus />);
    expect(screen.getByText(WAIT_PHONE)).toBeTruthy();
    mockState.jobs = [job({ id: 'j1', state: 'uploading' })];
    screen.rerender(<QueueStatus />);
    expect(screen.getByText('1 photo: Sending…')).toBeTruthy();
    expect(screen.queryByText(WAIT_PHONE)).toBeNull();
    mockState.jobs = [job({ id: 'j1', state: 'published' })];
    screen.rerender(<QueueStatus />);
    expect(screen.toJSON()).toBeNull();
  });

  it("COV-QUEUE-9 didn't send: the reason in plain words, Try again and Remove each reach the queue", () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed', errorCode: 'VIDEO_TOO_LONG' })];
    render(<QueueStatus />);
    expect(screen.getByText("1 photo: Didn't send")).toBeTruthy();
    expect(screen.getByText('This video is longer than 1 minute. Please pick a shorter one.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again to send this' }));
    expect(mockState.queue!.retry).toHaveBeenCalledWith('j1');
    fireEvent.press(screen.getByRole('button', { name: 'Remove this from the list' }));
    expect(mockState.queue!.remove).toHaveBeenCalledWith('j1');
    expect(screen.queryByText(GONE)).toBeNull();
  });

  it("COV-QUEUE-10 didn't send with no code: names the person to call", () => {
    mockState.helper = 'Chase';
    mockState.jobs = [job({ id: 'j1', state: 'failed' })];
    render(<QueueStatus />);
    expect(screen.getByText('Something went wrong. Try again, or call Chase.')).toBeTruthy();
  });

  it("COV-QUEUE-11 didn't send with no code and no helper (owner): no one is named", () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed' })];
    render(<QueueStatus />);
    expect(screen.getByText('Something went wrong. Try again.')).toBeTruthy();
  });

  it('COV-QUEUE-12 photo gone from the phone: says so, offers only Remove (no Try again)', () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed', itemGone: true, errorCode: 'NETWORK' })];
    render(<QueueStatus />);
    expect(screen.getByText(GONE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again to send this' })).toBeNull();
    expect(screen.queryByText("No internet right now. We'll keep trying.")).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Remove this from the list' }));
    expect(mockState.queue!.remove).toHaveBeenCalledWith('j1');
  });

  it('COV-QUEUE-13 the status area is a polite live region so a screen reader hears changes', () => {
    mockState.jobs = [job({ id: 'j1' })];
    const { UNSAFE_root } = render(<QueueStatus />);
    const live = UNSAFE_root.findAll(
      (n: { props: Record<string, unknown> }) => n.props.accessibilityLiveRegion === 'polite',
    );
    expect(live.length).toBeGreaterThan(0);
  });
});

describe('QueueStatus: a bulk pick (batch)', () => {
  it('COV-QUEUE-14 sending a batch is one line for all its posts, not a card each', () => {
    mockState.queue = queueMock({ b1: { done: 11, total: 48 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1' }),
      job({ id: 'j2', batchId: 'b1' }),
      job({ id: 'j3', batchId: 'b1' }),
    ];
    render(<QueueStatus />);
    expect(screen.getByText('Sending 12 of 48 photos…')).toBeTruthy();
    expect(screen.getAllByTestId(/^batch-/)).toHaveLength(1);
    expect(screen.queryByTestId('job-j1')).toBeNull();
    expect(mockState.queue!.batchProgress).toHaveBeenCalledWith('b1');
  });

  it('COV-QUEUE-15 a batch with one photo: "Sent 1 photo" (one, not many)', () => {
    mockState.queue = queueMock({ b1: { done: 1, total: 1 } });
    mockState.jobs = [job({ id: 'j1', batchId: 'b1', state: 'finalizing' })];
    render(<QueueStatus />);
    expect(screen.getByText('Sent 1 photo')).toBeTruthy();
  });

  it('COV-QUEUE-16 a batch waiting with some sent: "Sent 5 of 12 photos. Waiting to send the rest." plus the phone line', () => {
    mockState.queue = queueMock({ b1: { done: 5, total: 12 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1', state: 'finalizing' }),
      job({ id: 'j2', batchId: 'b1', state: 'failed-retryable' }),
    ];
    render(<QueueStatus />);
    expect(screen.getByText('Sent 5 of 12 photos. Waiting to send the rest.')).toBeTruthy();
    expect(screen.getByText(WAIT_PHONE)).toBeTruthy();
  });

  it('COV-QUEUE-17 a batch waiting with none sent: "1 photo waiting to send" / "4 photos waiting to send"', () => {
    mockState.queue = queueMock({ b1: { done: 0, total: 1 }, b2: { done: 0, total: 4 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1', state: 'failed-retryable' }),
      job({ id: 'j2', batchId: 'b2', state: 'failed-retryable' }),
    ];
    render(<QueueStatus />);
    expect(screen.getByText('1 photo waiting to send')).toBeTruthy();
    expect(screen.getByText('4 photos waiting to send')).toBeTruthy();
    expect(screen.getAllByText(WAIT_PHONE)).toHaveLength(2);
  });

  it("COV-QUEUE-18 a post of a batch that didn't send gets its own card with Try again; the rest stay one line", () => {
    mockState.queue = queueMock({ b1: { done: 1, total: 3 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1', state: 'uploading' }),
      job({ id: 'j2', batchId: 'b1', state: 'failed', errorCode: 'EXIF' }),
    ];
    render(<QueueStatus />);
    expect(screen.getByTestId('batch-b1')).toBeTruthy();
    expect(screen.getByTestId('job-j2')).toBeTruthy();
    expect(screen.queryByTestId('job-j1')).toBeNull();
    expect(
      screen.getByText("This photo couldn't be made private, so it wasn't sent. Try a different photo."),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again to send this' }));
    expect(mockState.queue!.retry).toHaveBeenCalledWith('j2');
  });

  it('COV-QUEUE-19 batch and single post side by side, each counted', () => {
    mockState.queue = queueMock({ b1: { done: 2, total: 6 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1' }),
      job({ id: 's1', items: [item('a'), item('b')], progress: { done: 1, total: 2 } }),
    ];
    render(<QueueStatus />);
    expect(screen.getByText('Sending 3 of 6 photos…')).toBeTruthy();
    expect(screen.getByText('2 photos: Sending 2 of 2…')).toBeTruthy();
  });
});

describe('QueueStatus: web (Chrome)', () => {
  beforeEach(() => setOS('web'));

  it('COV-QUEUE-20 a saved post waiting on the web: "You can close Chrome", no Keep Chrome open', () => {
    mockState.uploadStore = { memoryOnly: () => false };
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', items: [item('hearth-q:1')] })];
    render(<QueueStatus full />);
    expect(screen.getByText(WAIT_SAVED)).toBeTruthy();
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
    expect(screen.queryByText(WAIT_PHONE)).toBeNull();
  });

  it('COV-QUEUE-21 saved, with no store (Fake build): counts as saved, not memory-only', () => {
    mockState.uploadStore = null;
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', items: [item('hearth-q:1')] })];
    render(<QueueStatus full />);
    expect(screen.getByText(WAIT_SAVED)).toBeTruthy();
  });

  it('COV-QUEUE-22 memory-only post waiting, on Share (full): the whole "closing Chrome would stop it" line, once', () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', items: [item('blob:abc')] })];
    render(<QueueStatus full />);
    expect(screen.getByText(WAIT_MEMORY)).toBeTruthy();
    // A waiting card says it in its own words, so the top Keep Chrome open line is not said too.
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
  });

  it('COV-QUEUE-23 memory-only post waiting, on another tab: only the first sentence', () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', items: [item('blob:abc')] })];
    render(<QueueStatus />);
    expect(screen.getByText(WAIT_MEMORY_SHORT)).toBeTruthy();
    expect(screen.queryByText(WAIT_MEMORY)).toBeNull();
  });

  it('COV-QUEUE-24 a saved copy the store says lives only in memory counts as memory-only', () => {
    const memoryOnly = jest.fn((uri: string) => uri === 'hearth-q:mem');
    mockState.uploadStore = { memoryOnly };
    mockState.jobs = [job({ id: 'j1', state: 'failed-retryable', items: [item('hearth-q:mem')] })];
    render(<QueueStatus full />);
    expect(screen.getByText(WAIT_MEMORY)).toBeTruthy();
    expect(memoryOnly).toHaveBeenCalledWith('hearth-q:mem');
  });

  it.each(['draft', 'uploading', 'finalizing'] as const)(
    'COV-QUEUE-25 memory-only post %s, on Share: "Keep Chrome open" is said once at the top',
    (state) => {
      mockState.jobs = [
        job({ id: 'j1', state, items: [item('blob:abc')] }),
        job({ id: 'j2', state, items: [item('blob:def')] }),
      ];
      render(<QueueStatus full />);
      expect(screen.getAllByText(KEEP_OPEN)).toHaveLength(1);
    },
  );

  it('COV-QUEUE-26 memory-only post sending, on another tab: no Keep Chrome open (said once, on Share)', () => {
    mockState.jobs = [job({ id: 'j1', state: 'uploading', items: [item('blob:abc')] })];
    render(<QueueStatus />);
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
  });

  it('COV-QUEUE-27 a saved post sending on Share: no Keep Chrome open', () => {
    mockState.uploadStore = { memoryOnly: () => false };
    mockState.jobs = [job({ id: 'j1', state: 'uploading', items: [item('hearth-q:1')] })];
    render(<QueueStatus full />);
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
  });

  it("COV-QUEUE-28 a memory-only post that didn't send: no Keep Chrome open (it is not sending)", () => {
    mockState.jobs = [job({ id: 'j1', state: 'failed', items: [item('blob:abc')] })];
    render(<QueueStatus full />);
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again to send this' })).toBeTruthy();
  });

  it('COV-QUEUE-29 one memory-only waiting post and one sending: the waiting words, not Keep Chrome open too', () => {
    mockState.jobs = [
      job({ id: 'j1', state: 'failed-retryable', items: [item('blob:abc')] }),
      job({ id: 'j2', state: 'uploading', items: [item('blob:def')] }),
    ];
    render(<QueueStatus full />);
    expect(screen.getByText(WAIT_MEMORY)).toBeTruthy();
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
  });

  it('COV-QUEUE-30 a batch waiting on the web: saved says close Chrome is fine; memory-only says keep it open', () => {
    mockState.uploadStore = { memoryOnly: () => false };
    mockState.queue = queueMock({ b1: { done: 0, total: 2 }, b2: { done: 1, total: 3 } });
    mockState.jobs = [
      job({ id: 'j1', batchId: 'b1', state: 'failed-retryable', items: [item('hearth-q:1')] }),
      job({ id: 'j2', batchId: 'b2', state: 'failed-retryable', items: [item('blob:x')] }),
    ];
    render(<QueueStatus full />);
    expect(screen.getByText('2 photos waiting to send')).toBeTruthy();
    expect(screen.getByText('Sent 1 of 3 photos. Waiting to send the rest.')).toBeTruthy();
    expect(screen.getByText(WAIT_SAVED)).toBeTruthy();
    expect(screen.getByText(WAIT_MEMORY)).toBeTruthy();
  });

  it('COV-QUEUE-33 called with no props at all: behaves as a non-Share tab (short Chrome line, no Keep Chrome open)', () => {
    mockState.jobs = [
      job({ id: 'j1', state: 'failed-retryable', items: [item('blob:abc')] }),
      job({ id: 'j2', state: 'uploading', items: [item('blob:def')] }),
    ];
    // The app context is mocked (no real hooks), so the component can be called as a function with no argument.
    render(QueueStatus()!);
    expect(screen.getByText(WAIT_MEMORY_SHORT)).toBeTruthy();
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
  });

  it('COV-QUEUE-31 on a phone a non-saved uri is never memory-only: no Chrome words at all', () => {
    setOS('android');
    mockState.jobs = [job({ id: 'j1', state: 'uploading', items: [item('file:///x.jpg')] })];
    render(<QueueStatus full />);
    expect(screen.queryByText(/Chrome/)).toBeNull();
  });
});

describe('QueueStatus: Easy view and dark', () => {
  it('COV-QUEUE-32 Easy view, dark, large text: the same words and buttons, by role and label', () => {
    mockState.jobs = [
      job({ id: 'j1', state: 'failed', errorCode: 'NETWORK' }),
      job({ id: 'j2', state: 'failed-retryable', items: [item('a'), item('b')] }),
    ];
    render(
      <ThemeProvider easyView dark fontScale={1.5} followSystem={false}>
        <QueueStatus full />
      </ThemeProvider>,
    );
    expect(screen.getByText("1 photo: Didn't send")).toBeTruthy();
    expect(screen.getByText("No internet right now. We'll keep trying.")).toBeTruthy();
    expect(screen.getByText('2 photos: Waiting to send')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again to send this' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove this from the list' })).toBeTruthy();
  });
});
