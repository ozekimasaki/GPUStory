import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import type { PreviewAnnotations } from '../stories/previewAnnotations';
import { runtime } from '../stories/runtime';
import type { StoryIndexEntry } from '../stories/storyIndex';
import type { StoryMeta } from '../stories/types';
import { DocsProvider, Description, Meta, Primary, Stories, Controls, Source, ColorPalette, IconGallery, docsComponents } from './blocks';
import { compileMdxDoc } from './mdx';
import { resolveDocsOf, type DocsEntry } from './registry';
import { docgenFor, docgenNames } from './docgen';

interface DocsViewProps {
  entry: DocsEntry;
  storyEntries: readonly StoryIndexEntry[];
  stories: readonly StoryMeta[];
  preview: PreviewAnnotations;
}

function AutodocsPage({ entry, target }: { entry: DocsEntry; target: StoryMeta | null }) {
  if (!target) {
    return <p className="text-sm text-muted-foreground">autodocs の対象 story が見つかりません: {entry.storyId}</p>;
  }
  return (
    <>
      <Meta of={target.title} title={entry.title} />
      <Description of={target.title} />
      <Primary of={target.title} />
      <Controls of={target.title} />
      <Stories of={target.title} />
      <Source of={target.title} />
    </>
  );
}

export function DocsView({ entry, storyEntries, stories, preview }: DocsViewProps) {
  const runtimeSnap = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const target = useMemo(() => {
    if (entry.docsKind === 'autodocs') return stories.find((story) => story.id === entry.storyId) ?? null;
    const resolved = resolveDocsOf(entry.of, storyEntries);
    return resolved ? stories.find((story) => story.id === resolved.storyId) ?? null : null;
  }, [entry, stories, storyEntries]);

  const [MdxContent, setMdxContent] = useState<ComponentType<{ components?: Record<string, unknown> }> | null>(null);
  const [mdxError, setMdxError] = useState<string | null>(null);
  useEffect(() => {
    if (entry.docsKind !== 'mdx' || !entry.mdxPath) return;
    let cancelled = false;
    setMdxError(null);
    compileMdxDoc(entry.mdxPath)
      .then((Loaded) => {
        if (!cancelled) setMdxContent(() => Loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMdxError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [entry]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scDocs = {
      id: entry.id,
      kind: entry.docsKind,
      target: target?.id ?? null,
      mdxPath: entry.mdxPath ?? null,
      status: mdxError ? 'error' : entry.docsKind === 'autodocs' || MdxContent ? 'ready' : 'loading',
      docgen: {
        names: docgenNames(),
        target: target ? (docgenFor(target)?.props.length ?? 0) : 0,
      },
    };
  }, [entry, target, MdxContent, mdxError]);

  return (
    <div className="h-full overflow-y-auto" data-testid="docs-page" data-docs-id={entry.id} data-docs-kind={entry.docsKind}>
      <article className="mx-auto max-w-4xl px-6 py-6">
        <DocsProvider
          value={{
            entry,
            storyEntries,
            stories,
            preview,
            runtimeSnap,
            target,
          }}
        >
          {entry.docsKind === 'autodocs' ? (
            <AutodocsPage entry={entry} target={target} />
          ) : mdxError ? (
            <div role="alert" data-testid="docs-mdx-error" className="rounded-md border p-3 text-sm" style={{ borderColor: 'light-dark(#fca5a5,#7f1d1d)' }}>
              MDX の評価に失敗しました: {mdxError}
            </div>
          ) : MdxContent ? (
            <MdxContent components={docsComponents} />
          ) : (
            <p data-testid="docs-mdx-loading" className="text-sm text-muted-foreground">
              MDX をコンパイルしています…
            </p>
          )}
        </DocsProvider>
        {entry.docsKind === 'mdx' && (
          <footer className="mt-10 border-t pt-3 text-[11px] text-[light-dark(#a1a1aa,#71717a)]" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
            blocks: Meta / Title / Subtitle / Description / Primary / Canvas / Story / Stories / Source / Controls / ColorPalette / IconGallery
          </footer>
        )}
      </article>
    </div>
  );
}

export { ColorPalette, IconGallery };
