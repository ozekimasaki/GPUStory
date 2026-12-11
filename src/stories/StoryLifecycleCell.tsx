import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ExpandedStory, StoryContext } from './types';
import {
  beginInteraction,
  cancelInteraction,
  completeInteraction,
  errorMessage,
  runPlayExclusive,
  setInteractionLoaded,
  setInteractionPhase,
  setStepTarget,
} from './lifecycle';
import { expect, fireEvent, userEvent, waitFor, within } from './testApi';
import { StoryRuntimeProvider } from './runtimeContext';

interface Props {
  inst: ExpandedStory;
  context: StoryContext;
}

/**
 * loaders → beforeEach → render → play → afterEach を 1 セル単位で実行する。
 * lifecycle を持たない story では呼ばれない（既存の行列性能を変えない）。
 */
export function StoryLifecycleCell({ inst, context }: Props): ReactNode {
  const instRef = useRef(inst);
  instRef.current = inst;
  const contextRef = useRef(context);
  contextRef.current = context;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState<Record<string, unknown>>({});
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const current = instRef.current;
    beginInteraction(current);

    const run = async (): Promise<void> => {
      try {
        let loadedValues: Record<string, unknown> = {};
        if (current.loaders.length > 0) {
          setInteractionPhase(current.key, 'loaders');
          for (const loader of current.loaders) {
            const value = await loader({ ...contextRef.current, loaded: loadedValues });
            if (value && typeof value === 'object' && !Array.isArray(value)) {
              loadedValues = { ...loadedValues, ...(value as Record<string, unknown>) };
            }
            if (cancelled) return;
          }
        }
        if (cancelled) return;
        if (current.beforeEach.length > 0) {
          setInteractionPhase(current.key, 'beforeEach');
          for (const hook of current.beforeEach) {
            await hook({ ...contextRef.current, loaded: loadedValues });
            if (cancelled) return;
          }
        }
        if (cancelled) return;
        setInteractionLoaded(current.key, loadedValues);
        setInteractionPhase(current.key, 'render');
        setLoaded(loadedValues);
        setReady(true);
      } catch (error) {
        if (cancelled) return;
        const message = errorMessage(error);
        completeInteraction(current.key, message);
        setFailure(message);
        setReady(true);
      }
    };

    void run();
    return () => {
      cancelled = true;
      cancelInteraction(current.key);
    };
  }, []);

  useEffect(() => {
    if (!ready || failure) return;
    let cancelled = false;
    const current = instRef.current;
    const element = rootRef.current;

    void runPlayExclusive(async () => {
      if (cancelled) return;
      const playContext = {
        ...contextRef.current,
        loaded,
        canvasElement: element,
        canvas: element ? within(element) : null,
        userEvent,
        expect,
        fireEvent,
        waitFor,
      };
      setStepTarget({ cellKey: current.key, depth: 0 });
      let failureMessage: string | undefined;
      try {
        if (current.play) {
          setInteractionPhase(current.key, 'play');
          await current.play(playContext);
        }
      } catch (error) {
        failureMessage = errorMessage(error);
      } finally {
        setStepTarget(null);
      }
      try {
        if (current.afterEach.length > 0) {
          setInteractionPhase(current.key, 'afterEach');
          for (const hook of current.afterEach) {
            await hook({ ...contextRef.current, loaded, canvasElement: element });
          }
        }
      } catch (error) {
        failureMessage ??= errorMessage(error);
      }
      if (!cancelled) completeInteraction(current.key, failureMessage);
    });

    return () => {
      cancelled = true;
    };
    // loaded / context は play 開始時点の値を読む。args 更新だけで play を再実行しない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, failure]);

  if (failure) {
    return (
      <div data-testid="story-lifecycle-error" data-story-key={inst.storyKey} className="sc-lifecycle-error">
        {failure}
      </div>
    );
  }
  if (!ready) {
    return (
      <div data-testid="story-lifecycle-loading" data-story-key={inst.storyKey} className="sc-lifecycle-loading">
        Loading…
      </div>
    );
  }

  const renderContext: StoryContext = { ...context, loaded };
  return (
    <div ref={rootRef} data-testid="story-canvas-root" data-story-key={inst.storyKey} className="sc-canvas-root">
      <StoryRuntimeProvider
        value={{
          storyKey: inst.storyKey,
          args: inst.args,
          globals: renderContext.globals ?? inst.globals,
          parameters: inst.parameters,
          context: renderContext,
        }}
      >
        {inst.render(renderContext)}
      </StoryRuntimeProvider>
    </div>
  );
}
