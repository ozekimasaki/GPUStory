import { Film, FileDown, Gauge, GitCompare, MessageSquarePlus, ScanSearch, Sparkles } from 'lucide-react';
import { AiPanel } from '../ai/panel';
import { BenchPanel } from '../shell/BenchPanel';
import { ExportPanel } from '../shell/ExportPanel';
import { FilmstripPanel } from '../shell/FilmstripPanel';
import { InspectorPanel } from '../shell/InspectorPanel';
import { MarksPanel } from '../shell/MarksPanel';
import { VrtPanel } from '../shell/VrtPanel';
import type { StorycanvasPlugin } from './types';

/** 既存 4 パネルも新規 2 パネルも、同じプラグイン API の上に載せる。 */
export const builtinPlugins: StorycanvasPlugin[] = [
  {
    id: 'inspector',
    title: 'Inspect',
    icon: ScanSearch,
    placement: 'right',
    order: 10,
    render: (ctx) =>
      ctx.canvas ? (
        <InspectorPanel
          canvas={ctx.canvas}
          selection={[...ctx.selection]}
          drillPath={[...ctx.drillPath]}
          zoom={ctx.zoom}
          keyOfNode={ctx.actions.keyOfNode}
          onSelect={ctx.actions.selectLayer}
          onDrillTo={ctx.actions.drillTo}
          onClear={ctx.actions.clearSelection}
          onClose={() => ctx.actions.closePanel('inspector')}
        />
      ) : null,
  },
  {
    id: 'film',
    title: 'Film',
    icon: Film,
    placement: 'left',
    order: 20,
    render: (ctx) => (
      <FilmstripPanel
        state={ctx.film}
        canStart={ctx.canRecordFilm}
        onStart={ctx.actions.startFilm}
        onStop={ctx.actions.stopFilm}
        onClear={ctx.actions.clearFilm}
        onClose={() => ctx.actions.closePanel('film')}
      />
    ),
  },
  {
    id: 'bench',
    title: 'Bench',
    icon: Gauge,
    placement: 'right',
    order: 30,
    onActivate: (ctx) => ctx.actions.runBench(),
    render: (ctx) => (ctx.bench ? <BenchPanel result={ctx.bench} onClose={() => ctx.actions.closePanel('bench')} /> : null),
  },
  {
    id: 'vrt',
    title: 'VRT',
    icon: GitCompare,
    placement: 'right',
    order: 40,
    // 一覧は dev サーバーの API なので、起動時ではなくパネルを開いたときに読む
    // （静的ビルドでは /__storycanvas/baselines が無い）。
    onActivate: (ctx) => {
      ctx.actions.refreshBaselines();
      ctx.actions.runVrt();
    },
    render: (ctx) => (
      <VrtPanel
        result={ctx.vrt}
        baselineResult={ctx.baselineResult}
        baselines={[...ctx.baselines]}
        busy={ctx.busy}
        onSaveBaselines={ctx.actions.saveBaselines}
        onCompare={ctx.actions.compareBaselines}
        onDeleteBaseline={ctx.actions.deleteBaseline}
        onRefreshBaselines={ctx.actions.refreshBaselines}
        onClose={() => ctx.actions.closePanel('vrt')}
      />
    ),
  },
  {
    id: 'marks',
    title: 'Marks',
    icon: MessageSquarePlus,
    placement: 'left',
    order: 50,
    render: (ctx) => (
      <MarksPanel
        marks={ctx.marks}
        canTarget={ctx.selection.length > 0}
        onAdd={ctx.actions.addMark}
        onRemove={ctx.actions.removeMark}
        onResolved={ctx.actions.setMarkResolved}
        onClose={() => ctx.actions.closePanel('marks')}
      />
    ),
  },
  {
    id: 'ai',
    title: 'AI',
    icon: Sparkles,
    placement: 'right',
    order: 60,
    render: (ctx) => <AiPanel ctx={ctx} onClose={() => ctx.actions.closePanel('ai')} />,
  },
  {
    id: 'export',
    title: 'Export',
    icon: FileDown,
    placement: 'right',
    order: 70,
    render: (ctx) => <ExportPanel instances={ctx.layout.instances} onClose={() => ctx.actions.closePanel('export')} />,
  },
];
