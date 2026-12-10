import type { ExportAdapter } from './types';

const adapters = new Map<string, ExportAdapter>();

export function registerExportAdapter(adapter: ExportAdapter): void {
  adapters.set(adapter.id, adapter);
}

export function unregisterExportAdapter(id: string): boolean {
  return adapters.delete(id);
}

export function listExportAdapters(): ExportAdapter[] {
  return [...adapters.values()];
}

export function getExportAdapter(id: string): ExportAdapter | undefined {
  return adapters.get(id);
}
