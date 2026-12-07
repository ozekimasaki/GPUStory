import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/card',
  title: 'Card',
  component: Card,
  tags: ['shadcn', 'surface'],
  height: 200,
  variants: [
    {
      id: 'basic',
      label: 'Basic',
      props: {},
      render: () => (
        <Card style={{ width: '100%' }}>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>You have 3 unread messages.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm">Mark all as read to clear the badge.</p>
          </CardContent>
        </Card>
      ),
    },
    {
      id: 'footer',
      label: 'With footer',
      props: {},
      height: 220,
      render: () => (
        <Card style={{ width: '100%' }}>
          <CardHeader>
            <CardTitle>Deploy</CardTitle>
            <CardDescription>Production build is ready.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm">All checks passed on the main branch.</p>
          </CardContent>
          <CardFooter className="border-t">
            <CardDescription>Updated 2 minutes ago</CardDescription>
          </CardFooter>
        </Card>
      ),
    },
    {
      id: 'action',
      label: 'With action',
      props: {},
      render: () => (
        <Card style={{ width: '100%' }}>
          <CardHeader>
            <CardTitle>Storage</CardTitle>
            <CardDescription>64% of 10 GB used.</CardDescription>
            <CardAction>
              <Badge>New</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="text-sm">Upgrade to keep automatic backups.</p>
          </CardContent>
        </Card>
      ),
    },
  ],
});