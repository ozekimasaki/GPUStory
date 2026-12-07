import { AlertCircle, Terminal } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/alert',
  title: 'Alert',
  component: Alert,
  tags: ['shadcn', 'feedback'],
  height: 120,
  variants: [
    {
      id: 'default',
      label: 'Default',
      props: {},
      render: () => (
        <Alert style={{ width: '100%' }}>
          <AlertTitle>Heads up</AlertTitle>
          <AlertDescription>You can add components to your app using the CLI.</AlertDescription>
        </Alert>
      ),
    },
    {
      id: 'destructive',
      label: 'Destructive',
      props: {},
      render: () => (
        <Alert variant="destructive" style={{ width: '100%' }}>
          <AlertCircle />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>Your session has expired. Please sign in again.</AlertDescription>
        </Alert>
      ),
    },
    {
      id: 'icon',
      label: 'With icon',
      props: {},
      render: () => (
        <Alert style={{ width: '100%' }}>
          <Terminal />
          <AlertTitle>Build finished</AlertTitle>
          <AlertDescription>2 warnings, 0 errors. Output written to dist.</AlertDescription>
        </Alert>
      ),
    },
  ],
});