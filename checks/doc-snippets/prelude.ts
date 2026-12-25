// Ambient vocabulary for the builder docs' code fences.
//
// Prose snippets stay terse because the names they lean on are declared here
// once, typed against the real surface. This file is itself contract surface:
// if it stops type-checking, that's a catch, not noise. (It is a checked .ts
// module, NOT a .d.ts — skipLibCheck would silently swallow errors in a
// declaration file, which is how a bad import hid on the gate's first run.) Review rule: a snippet
// edit that adds boilerplate to satisfy the gate is wrong — extend this
// prelude instead.
import type {
  XynologSession as _XynologSession,
  OpenedSession as _OpenedSession,
  XynologClient as _XynologClient,
  ResourceId as _ResourceId,
  AnnotationId as _AnnotationId,
  GatheredContext as _GatheredContext,
  SessionStorage as _SessionStorage,
  KnowledgeBase as _KnowledgeBase,
  ResourceDescriptor as _ResourceDescriptor,
  Annotation as _Annotation,
  TagSchema as _TagSchema,
  CacheState as _CacheState,
  AccessToken as _AccessToken,
  Logger as _Logger,
  StateUnit as _StateUnit,
  Watched as _Watched,
  JobId as _JobId,
  UserId as _UserId,
  DeviceCode as _DeviceCode,
  AgentSession as _AgentSession,
  SignInFiles as _SignInFiles,
  ClientTiming as _ClientTiming,
  TransportTiming as _TransportTiming,
  ByteSource as _ByteSource,
} from '@xynolog/sdk';
import type {
  GenerationJobParams as _GenerationJobParams,
  components as _components,
} from '@xynolog/core';
import type { FaultyTransport as _FaultyTransport } from '@xynolog/sdk/testing';
import type { ShellStateUnit as _ShellStateUnit } from '@xynolog/react-ui';

declare global {
  // ── type vocabulary snippets use in annotations ──────────────────────
  type XynologSession = _XynologSession;
  type XynologClient = _XynologClient;
  type StateUnit = _StateUnit;
  type Watched<T> = _Watched<T>;
  const watched: typeof import('@xynolog/sdk').watched;
  type CacheState<T> = _CacheState<T>;
  type AccessToken = _AccessToken;
  type ShellStateUnit = _ShellStateUnit;
  type Observable<T> = import('rxjs').Observable<T>;
  type Subscription = import('rxjs').Subscription;
  type BehaviorSubject<T> = import('rxjs').BehaviorSubject<T>;
  const BehaviorSubject: typeof import('rxjs').BehaviorSubject;

  // ── sample-local placeholder types (STATE-UNITS anatomy/composition) ─
  type Input = { resourceId: _ResourceId };
  type Result = unknown;
  type ComposeParams = Record<string, unknown>;
  type ComposePageStateUnit = _StateUnit;

  // ── the signed-in world most snippets assume ─────────────────────────
  /** A signed-in session (long-running consumers). */
  const session: _XynologSession;
  /** What a script's sign-in gives: the session and the client it was built with, ended together. */
  const opened: _OpenedSession;
  /** A wired-up client — one-shot scripts call it `xynolog`, sessions `client`. */
  const xynolog: _XynologClient;
  const client: _XynologClient;
  /** A worker's sign-in (`startAgentSession`): the agent its work is attributed to. */
  const agent: _AgentSession;
  /** The scriptable test transport from `@xynolog/sdk/testing` snippets. */
  const transport: _FaultyTransport;
  const token$: import('rxjs').BehaviorSubject<_AccessToken | null>;
  /**
   * The caller's timing: what each request of a client, and of its HTTP
   * transport, waits. A script builds them from `@xynolog/core`'s
   * `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`; the SDK reads
   * neither itself.
   */
  const clientTiming: _ClientTiming;
  const transportTiming: _TransportTiming;

  // ── ids and domain values ────────────────────────────────────────────
  const resourceId: _ResourceId;
  const rId: _ResourceId;
  const sourceDocId: _ResourceId;
  const targetDocId: _ResourceId;
  const targetResourceId: _ResourceId;
  const claimId: _ResourceId;
  const annotationId: _AnnotationId;
  const aId: _AnnotationId;
  const referenceId: _AnnotationId;
  const refId: _AnnotationId;
  const jobId: _JobId;
  const userId: _UserId;
  const resource: _ResourceDescriptor;
  const annotation: _Annotation;
  const context: _GatheredContext;
  const ctx: _GatheredContext;
  const gatheredContext: _GatheredContext;
  const resourceContext: _GatheredContext;
  /** A `yield` job's params: what to make, and the gathered context to make it from. */
  const params: _GenerationJobParams;
  const input: _components['schemas']['CreateAnnotationRequest'];
  const MY_TAG_SCHEMA: _TagSchema;
  const kb: _KnowledgeBase;
  const storage: _SessionStorage;
  /** A program's files over the directory a `SignInStore` keeps its sign-ins in. */
  const signInFiles: _SignInFiles;
  const logger: _Logger;
  const sub: Subscription;
  const ourSubs: Subscription[];
  const error: Error;
  const file: File;
  /** The files of one resource: its display, the drawing that was made from, and a small copy. */
  const picture: _ByteSource;
  const drawing: _ByteSource;
  const thumbnail: _ByteSource;
  const entityTypes: string[];
  const orchestrator: { run(): Promise<void> };
  const pageOne: Record<string, unknown>;
  const pageTwo: Record<string, unknown>;

  // ── plain scalars snippets pass around ───────────────────────────────
  const question: string;
  const text: string;
  const email: string;
  const password: string;
  const baseUrl: string;
  const kbId: string;
  const did: string;
  const kbsJsonPath: string;
  const credential: string;
  const newToken: string;
  const refreshToken: string;
  const content: string;
  const start: number;
  const end: number;

  // ── the app around the snippet (UI callbacks, logging, IO, tests) ────
  /**
   * Where the device grant shows a person the code to approve. Typed against
   * the real callback, not the loose stand-ins below: its argument is the only
   * thing a reader of that snippet needs to know the shape of.
   */
  const onCode: (code: _DeviceCode) => void;
  /** Stand-ins for "your app's UI reacts here" — shape deliberately loose. */
  const render: (...args: unknown[]) => void;
  const highlight: (...args: unknown[]) => void;
  const log: (...args: unknown[]) => void;
  const setPct: (...args: unknown[]) => void;
  const updateProgress: (...args: unknown[]) => void;
  const showProgress: (...args: unknown[]) => void;
  const showSkeleton: (...args: unknown[]) => void;
  const showError: (...args: unknown[]) => void;
  const showLoadFailure: (...args: unknown[]) => void;
  const showManualEntryOnly: (...args: unknown[]) => void;
  const renderManagedKbs: (...args: unknown[]) => void;
  const retry: (...args: unknown[]) => void;
  const reauthenticate: (...args: unknown[]) => void;
  const celebrate: (...args: unknown[]) => void;
  /** Bring-your-own IO for the textDiscovery snippet (node's fs.readFile shape). */
  const readFile: (path: string, encoding: 'utf8') => Promise<string>;
  /** Test-framework stand-in for DEVELOPER-GUIDE testing snippets. */
  function expect(value: unknown): {
    toHaveLength(n: number): void;
    toMatchObject(shape: Record<string, unknown>): void;
    toBe(v: unknown): void;
  };
}

export {};
