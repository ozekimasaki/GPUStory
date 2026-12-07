import { Skeleton } from '../../components/ui/skeleton';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/skeleton',
  title: 'Skeleton',
  component: Skeleton,
  tags: ['shadcn', 'feedback'],
  height: 160,
  variants: [
    {
      id: 'card',
      label: 'Card',
      props: {},
      animated: true,
      render: () => (
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 16 }}>
          <Skeleton className="size-12 rounded-full" />
          <div style={{ flex: 1, display: 'grid', gap: 8 }}>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ),
    },
    {
      id: 'text',
      label: 'Text',
      props: {},
      animated: true,
      render: () => (
        <div style={{ width: '100%', display: 'grid', gap: 8 }}>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ),
    },
  ],
});