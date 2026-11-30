// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Last line of defense (SPEC-BB-THEME BBT-15): Building Blocks' ErrorBoundary with Hearth's words, problem log (DBG-1)
// and error report (BETA-OPS-1). BB hands over only the error's type and code, never its message, so nothing private
// can reach either.
import { ErrorBoundary as BBErrorBoundary, type SafeError } from '@holroyd/building-blocks/app-kit';
import React, { type ReactNode } from 'react';
import type { ClientErrorReport } from '../api/types';
import { recordProblem } from '../errors/problemLog';
import { errorReport } from '../errors/report';

interface Props {
  children: ReactNode;
  helper?: string | null;
  /** BETA-OPS-1: sends our own error report (no third-party SDK). */
  onReport?: (r: ClientErrorReport) => Promise<void>;
  screen?: string;
}

/** The two readers of an error (the debug log, the report) want an Error with a name and a code, nothing more. */
const asError = (e: SafeError) => Object.assign(new Error(), e);

export function ErrorBoundary({ children, helper, onReport, screen }: Props) {
  return (
    <BBErrorBoundary
      screen={screen}
      message={`Close Hearth and open it again. If it keeps happening, call ${helper ?? 'the person who set it up for you'}.`}
      onError={(safe, where) => {
        const e = asError(safe);
        recordProblem(e, where); // DBG-1: debug builds only, redacted
        return onReport?.(errorReport(e, where));
      }}
    >
      {children}
    </BBErrorBoundary>
  );
}
