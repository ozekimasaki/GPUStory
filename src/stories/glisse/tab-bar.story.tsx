import { TabBar } from 'glisse';
import { Bell, Home, Search, User } from 'lucide-react';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/tab-bar',
  title: 'TabBar',
  component: TabBar,
  tags: ['glisse', 'navigation'],
  height: 96,
  variants: [
    {
      id: 'three',
      label: 'Three',
      props: {
        style: { width: '100%' },
        defaultValue: 'home',
        items: [
          { value: 'home', label: 'Home' },
          { value: 'search', label: 'Search' },
          { value: 'settings', label: 'Settings' },
        ],
      },
    },
    {
      id: 'five',
      label: 'Five',
      props: {
        style: { width: '100%' },
        defaultValue: 'home',
        items: [
          { value: 'home', label: 'Home' },
          { value: 'search', label: 'Search' },
          { value: 'user', label: 'Profile' },
          { value: 'bell', label: 'Alerts' },
          { value: 'settings', label: 'Settings' },
        ],
      },
    },
    {
      id: 'icons',
      label: 'Icons',
      height: 104,
      props: {
        style: { width: '100%' },
        defaultValue: 'home',
        items: [
          { value: 'home', label: 'Home', icon: <Home /> },
          { value: 'search', label: 'Search', icon: <Search /> },
          { value: 'user', label: 'Profile', icon: <User /> },
          { value: 'bell', label: 'Alerts', icon: <Bell /> },
        ],
      },
    },
    {
      id: 'selected-last',
      label: 'Selected last',
      props: {
        style: { width: '100%' },
        defaultValue: 'settings',
        items: [
          { value: 'home', label: 'Home' },
          { value: 'search', label: 'Search' },
          { value: 'settings', label: 'Settings' },
        ],
      },
    },
  ],
});