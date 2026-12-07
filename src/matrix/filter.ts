import type { ExpandedStory } from '../stories/types';

export function filterInstances(instances: ExpandedStory[], query: string, tags: string[]): ExpandedStory[] {
  const q = query.trim().toLowerCase();
  return instances.filter((i) => {
    if (tags.length > 0 && !tags.every((t) => i.tags.includes(t))) return false;
    if (!q) return true;
    return (
      i.label.toLowerCase().includes(q) ||
      i.storyId.toLowerCase().includes(q) ||
      i.key.toLowerCase().includes(q)
    );
  });
}