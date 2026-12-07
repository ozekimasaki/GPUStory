import type { Rect } from '../canvas/adapter';
import type { ExpandedStory, StoryInstance, Theme } from '../stories/types';

const COL_GAP = 24;
const ROW_GAP = 24;
const SECTION_GAP = 160;
const SECTIONS_PER_ROW = 3;
const LABEL_H = 32;
const CELL_PAD_X = 32;
const CELL_PAD_Y = 40;

export interface SectionLayout {
  id: string;
  title: string;
  rect: Rect;
}

export interface MatrixLayout {
  instances: StoryInstance[];
  labels: { key: string; rect: Rect; text: string }[];
  sections: SectionLayout[];
  bounds: Rect;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function layoutMatrix(expanded: ExpandedStory[]): MatrixLayout {
  const byStory = new Map<string, ExpandedStory[]>();
  for (const e of expanded) {
    const list = byStory.get(e.storyId);
    if (list) list.push(e);
    else byStory.set(e.storyId, [e]);
  }

  const rowMap = new Map<string, { locale: string; theme: Theme; width: number }>();
  for (const e of expanded) rowMap.set(`${e.locale}/${e.theme}/${e.width}`, { locale: e.locale, theme: e.theme, width: e.width });
  const rows = [...rowMap.values()].sort((a, b) =>
    a.theme === b.theme
      ? a.width === b.width
        ? a.locale.localeCompare(b.locale)
        : a.width - b.width
      : a.theme === 'light'
        ? -1
        : 1,
  );

  const instances: StoryInstance[] = [];
  const labels: MatrixLayout['labels'] = [];
  const sections: SectionLayout[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowMaxH = 0;
  let inRow = 0;

  for (const [storyId, items] of byStory) {
    const variantIds = [...new Set(items.map((i) => i.variantId))];
    const sectionRows = rows.filter((r) =>
      items.some((i) => i.theme === r.theme && i.width === r.width && i.locale === r.locale),
    );
    const colWidths = variantIds.map((vid) =>
      Math.max(...items.filter((i) => i.variantId === vid).map((i) => i.width + CELL_PAD_X)),
    );
    const rowHeights = sectionRows.map((r) =>
      Math.max(
        ...items
          .filter((i) => i.theme === r.theme && i.width === r.width && i.locale === r.locale)
          .map((i) => i.bodyHeight + CELL_PAD_Y),
      ),
    );
    const sectionW = sum(colWidths) + COL_GAP * Math.max(0, variantIds.length - 1);
    const sectionH = LABEL_H + ROW_GAP + sum(rowHeights) + ROW_GAP * Math.max(0, sectionRows.length - 1);

    if (inRow === SECTIONS_PER_ROW) {
      cursorX = 0;
      cursorY += rowMaxH + SECTION_GAP;
      rowMaxH = 0;
      inRow = 0;
    }
    const sx = cursorX;
    const sy = cursorY;
    const title = items[0].label.split(' · ')[0];

    labels.push({ key: `${storyId}/label`, rect: { x: sx, y: sy, width: 400, height: LABEL_H }, text: title });

    let rowY = sy + LABEL_H + ROW_GAP;
    sectionRows.forEach((r, ri) => {
      let colX = sx;
      variantIds.forEach((vid, vi) => {
        const item = items.find(
          (i) => i.variantId === vid && i.theme === r.theme && i.width === r.width && i.locale === r.locale,
        );
        if (item) {
          instances.push({
            ...item,
            rect: { x: colX, y: rowY, width: r.width + CELL_PAD_X, height: item.bodyHeight + CELL_PAD_Y },
          });
        }
        colX += colWidths[vi] + COL_GAP;
      });
      rowY += rowHeights[ri] + ROW_GAP;
    });

    sections.push({ id: storyId, title, rect: { x: sx, y: sy, width: sectionW, height: sectionH } });
    cursorX += sectionW + SECTION_GAP;
    rowMaxH = Math.max(rowMaxH, sectionH);
    inRow++;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of [...instances.map((i) => i.rect), ...labels.map((l) => l.rect)]) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const bounds: Rect =
    minX === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };

  return { instances, labels, sections, bounds };
}