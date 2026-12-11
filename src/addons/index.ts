import { installHighlightAddon } from './highlight';
import './demo';

// Highlight は Storybook と同じ channel イベントで動く。story より先に常駐させる。
installHighlightAddon();
