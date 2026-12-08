export const GENERATED_DIR = 'generated';

export function slugify(text: string): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return ascii || `story-${Date.now().toString(36)}`;
}

/** モック経路用のテンプレート。実 LLM ではモデルが code を返す。 */
export function templateStoryCode(title: string, description: string, slug: string): string {
  const safeTitle = title.replace(/'/g, '');
  const safeDescription = description.replace(/\r?\n/g, ' ').replace(/\*\//g, '');
  return `// ${safeDescription}
import { Button } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: '${GENERATED_DIR}/${slug}',
  title: '${safeTitle}',
  component: Button,
  tags: ['ai', 'generated'],
  height: 96,
  variants: [
    { id: 'default', label: 'Default', props: { children: '${safeTitle}' } },
    { id: 'filled', label: 'Filled', props: { variant: 'filled', children: '${safeTitle}' } },
    { id: 'disabled', label: 'Disabled', props: { disabled: true, children: '${safeTitle}' } },
  ],
});
`;
}

export function storyFileName(title: string): string {
  return `${GENERATED_DIR}/${slugify(title)}.story.tsx`;
}
