import { installHighlightAddon } from './highlight';
import './demo';
import './a11y';

// Highlight は Storybook と同じ channel イベントで動く。story より先に常駐させる。
installHighlightAddon();
