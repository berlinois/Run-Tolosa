import { registerPlugin } from '@capacitor/core';

export interface ExportResult {
  fileName: string;
  location: string;
  walkCount: number;
}

/** Pont vers android/.../export/ExportPlugin.java */
export interface ExportPlugin {
  suggestedFileName(): Promise<{ fileName: string }>;
  exportToDownloads(): Promise<ExportResult>;
  exportToPicker(): Promise<ExportResult>;
  /** Ouvre le sélecteur de fichiers et ajoute les marches du zip absentes du téléphone. */
  importFromPicker(): Promise<ImportResult>;
}

export interface ImportResult {
  /** marches ajoutées */
  imported: number;
  /** marches déjà présentes, laissées telles quelles */
  skipped: number;
}

export const Export = registerPlugin<ExportPlugin>('Export');
