export interface CatalogTask {
  id: string;
  title: string;
  inpFile?: string;
  description: string;
  tooltip?: string;
  icon: string;
  type: 'catalog-view' | 'interactive-creator' | 'submechanism-creator' | 'submechanism-path-set' | 'manage-path-sets' | 'combine-submechanisms' | 'generic-file-input' | 'read-check-store' | 'rxn-pat-generator' | 'graphical-molecule-input' | 'test-reaction-pattern' | 'mechanism-pathway-creator' | 'examine-mechanism-path' | 'examine-mechanism-path-sets' | 'search-structure' | 'admin-panel' | 'analysis-transfer' | 'analysis-native-import' | 'analysis-mechanism-paths' | 'analysis-workspace' | 'analysis-setup';
}

export interface TaskCategory {
  id: string;
  title: string;
  description: string;
  tooltip?: string;
  icon: string;
  badge: string;
  badgeColor: 'primary' | 'accent' | 'warn';
  isExpanded?: boolean;
  tasks: CatalogTask[];
}
