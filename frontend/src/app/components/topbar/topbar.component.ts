import { CommonModule, NgClass, NgIf } from '@angular/common';
import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConnectionState } from '../../models/chat.types';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule, FormsModule, NgClass, NgIf],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.css'
})
export class TopbarComponent implements OnChanges {
  @Input() status: ConnectionState = 'offline';
  @Input() statusTone = '';
  @Input() statusTitle = '';
  @Input() isConnected = false;
  @Input() mode: 'global' | 'proximity' = 'global';
  @Input() lat = 0;
  @Input() lon = 0;
  @Input() locationBusy = false;
  @Input() modeDialogOpen = false;

  @Output() modeDialogOpenChange = new EventEmitter<boolean>();
  @Output() connectRequested = new EventEmitter<{ mode: 'global' | 'proximity'; lat: number; lon: number }>();
  @Output() disconnectRequested = new EventEmitter<void>();
  @Output() nextRequested = new EventEmitter<void>();
  @Output() latChange = new EventEmitter<number>();
  @Output() lonChange = new EventEmitter<number>();
  @Output() useLocationRequested = new EventEmitter<void>();

  @ViewChild('modePopover') modePopover?: ElementRef<HTMLDivElement>;
  @ViewChild('modeTrigger') modeTrigger?: ElementRef<HTMLButtonElement>;

  modeSelection: 'global' | 'proximity' = 'global';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode']) {
      this.modeSelection = this.mode;
    }

    if (changes['modeDialogOpen'] && this.modeDialogOpen) {
      this.modeSelection = this.mode;
    }
  }

  get connectDisabled(): boolean {
    return this.status === 'connecting' || this.isConnected;
  }

  toggleModeDialog(event?: Event): void {
    event?.stopPropagation();
    if (this.connectDisabled) {
      return;
    }

    const nextState = !this.modeDialogOpen;
    this.modeSelection = this.mode;
    this.modeDialogOpen = nextState;
    this.modeDialogOpenChange.emit(this.modeDialogOpen);
  }

  closeModeDialog(): void {
    if (!this.modeDialogOpen) {
      return;
    }
    this.modeDialogOpen = false;
    this.modeDialogOpenChange.emit(false);
  }

  confirmSelection(): void {
    this.connectRequested.emit({ mode: this.modeSelection, lat: this.lat, lon: this.lon });
  }

  onLatChange(value: string | number): void {
    this.latChange.emit(this.normalizeCoordinate(value));
  }

  onLonChange(value: string | number): void {
    this.lonChange.emit(this.normalizeCoordinate(value));
  }

  requestLocation(): void {
    this.useLocationRequested.emit();
  }

  onNext(): void {
    this.nextRequested.emit();
  }

  onDisconnect(): void {
    this.disconnectRequested.emit();
  }

  private normalizeCoordinate(value: string | number): number {
    if (value === '' || value === null || value === undefined) {
      return Number.NaN;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }

  @HostListener('document:click', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    if (!this.modeDialogOpen) {
      return;
    }

    const target = event.target as Node | null;
    if (!target) {
      this.closeModeDialog();
      return;
    }

    if (this.modePopover?.nativeElement.contains(target) || this.modeTrigger?.nativeElement.contains(target)) {
      return;
    }

    this.closeModeDialog();
  }
}
