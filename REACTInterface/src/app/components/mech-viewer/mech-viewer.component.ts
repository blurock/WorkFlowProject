import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDividerModule } from '@angular/material/divider';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import {
  MechCoefficientRow,
  MechFileData,
  MechReactionClassGroup
} from '../../models/task-list.models';
import { MechReactionsCardComponent } from '../task-list-view/cards/mech-reactions-card.component';

export interface MechClassViewItem {
  index: number;
  className: string;
  reactions: { multiplicity: string; equation: string }[];
  coefficients?: MechCoefficientRow;
  isExpanded: boolean;
}

@Component({
  selector: 'app-mech-viewer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
    MatDividerModule,
    MatSnackBarModule
  ],
  templateUrl: './mech-viewer.component.html',
  styleUrls: ['./mech-viewer.component.scss']
})
export class MechViewerComponent implements OnChanges {
  @Input() public mechContent: string = '';
  @Input() public filename: string = '';
  @Input() public lineWrap: boolean = false;

  public parsedData: MechFileData | null = null;
  public allClasses: MechClassViewItem[] = [];
  public filteredClasses: MechClassViewItem[] = [];
  public totalReactionCount: number = 0;
  public filterQuery: string = '';
  public showAsciiView: boolean = false;

  constructor(private snackBar: MatSnackBar) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mechContent'] || changes['filename']) {
      this.parseContent();
    }
  }

  private parseContent(): void {
    this.filterQuery = '';
    this.showAsciiView = false;

    if (!this.mechContent || !this.mechContent.trim()) {
      this.parsedData = null;
      this.allClasses = [];
      this.filteredClasses = [];
      this.totalReactionCount = 0;
      return;
    }

    const parsed = MechReactionsCardComponent.parseMechFileContent(this.mechContent);
    this.parsedData = parsed;

    const coeffMap = new Map<string, MechCoefficientRow>();
    for (const c of parsed.coefficients || []) {
      if (c.rxnClass) {
        coeffMap.set(c.rxnClass.trim().toLowerCase(), c);
      }
    }

    let rxnTotal = 0;
    this.allClasses = (parsed.reactionClasses || []).map((group: MechReactionClassGroup, idx: number) => {
      const rxns = group.reactions || [];
      rxnTotal += rxns.length;
      return {
        index: idx + 1,
        className: group.className || `Reaction Class ${idx + 1}`,
        reactions: rxns.map(r => ({
          multiplicity: r.multiplicity || '1',
          equation: r.equation
        })),
        coefficients: coeffMap.get((group.className || '').trim().toLowerCase()),
        isExpanded: false
      };
    });

    this.totalReactionCount = rxnTotal;
    this.updateFilteredClasses();

    // If no reaction classes could be parsed, default straight to ASCII view
    if (this.allClasses.length === 0) {
      this.showAsciiView = true;
    }
  }

  public updateFilteredClasses(): void {
    const q = (this.filterQuery || '').trim().toLowerCase();
    if (!q) {
      this.filteredClasses = [...this.allClasses];
      return;
    }
    this.filteredClasses = this.allClasses.filter(cls =>
      cls.className.toLowerCase().includes(q) ||
      cls.reactions.some(r => r.equation.toLowerCase().includes(q))
    );
  }

  public clearFilter(): void {
    this.filterQuery = '';
    this.updateFilteredClasses();
  }

  public toggleClass(cls: MechClassViewItem): void {
    cls.isExpanded = !cls.isExpanded;
  }

  public get isAllExpanded(): boolean {
    return this.filteredClasses.length > 0 && this.filteredClasses.every(c => c.isExpanded);
  }

  public toggleAllClasses(): void {
    const nextState = !this.isAllExpanded;
    this.filteredClasses.forEach(c => (c.isExpanded = nextState));
  }

  public toggleAsciiView(): void {
    this.showAsciiView = !this.showAsciiView;
  }

  public copyClassReactions(cls: MechClassViewItem, event?: Event): void {
    if (event) event.stopPropagation();
    const lines = [
      `REACTIONCLASS = ${cls.className}`,
      ...cls.reactions.map(r => `  ${r.multiplicity}  ${r.equation}`)
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      this.snackBar.open(`Copied ${cls.reactions.length} reaction(s) from '${cls.className}'`, 'OK', { duration: 2500 });
    });
  }

  public trackByClass(_idx: number, cls: MechClassViewItem): string {
    return `${cls.index}:${cls.className}`;
  }
}
