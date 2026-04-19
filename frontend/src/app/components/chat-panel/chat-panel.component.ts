import { CommonModule, NgClass, NgFor, NgIf } from '@angular/common';
import {
  AfterViewChecked,
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatEntry, ChatRole } from '../../models/chat.types';
import { ChatBubbleComponent } from '../chat-bubble/chat-bubble.component';

@Component({
  selector: 'app-chat-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, NgClass, NgFor, NgIf, ChatBubbleComponent],
  templateUrl: './chat-panel.component.html',
  styleUrl: './chat-panel.component.css'
})
export class ChatPanelComponent implements OnChanges, AfterViewInit, AfterViewChecked {
  @Input() logs: ChatEntry[] = [];
  @Input() canChat = false;
  @Input() messageText = '';

  @Output() messageTextChange = new EventEmitter<string>();
  @Output() send = new EventEmitter<void>();

  @ViewChild('chatFeed') chatFeed?: ElementRef<HTMLDivElement>;
  @ViewChild('messageInput') messageInput?: ElementRef<HTMLInputElement>;

  private lastRenderedLogCount = 0;
  private pendingScroll = false;
  private pendingComposerFocus = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['logs']) {
      this.requestScrollToBottom();
    }

    if (changes['canChat'] && this.canChat) {
      this.requestComposerFocus();
    }
  }

  ngAfterViewInit(): void {
    this.requestScrollToBottom();
    this.flushUiQueues();
  }

  ngAfterViewChecked(): void {
    this.flushUiQueues();
  }

  isRoleBoundary(index: number, role: ChatRole): boolean {
    const next = this.logs[index + 1];
    return !next || next.role !== role;
  }

  onMessageChange(value: string): void {
    this.messageTextChange.emit(value);
  }

  onSend(): void {
    this.send.emit();
  }

  requestScrollToBottom(): void {
    this.pendingScroll = true;
  }

  requestComposerFocus(): void {
    this.pendingComposerFocus = true;
  }

  private flushUiQueues(): void {
    if ((this.pendingScroll || this.logs.length !== this.lastRenderedLogCount) && this.chatFeed?.nativeElement) {
      this.scrollToBottom();
    }

    if (this.pendingComposerFocus && this.canChat) {
      this.focusComposer();
    }
  }

  private scrollToBottom(): void {
    const el = this.chatFeed?.nativeElement;
    if (!el) {
      return;
    }

    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      this.lastRenderedLogCount = this.logs.length;
      this.pendingScroll = false;
    });
  }

  private focusComposer(): void {
    const input = this.messageInput?.nativeElement;
    if (!input) {
      return;
    }

    requestAnimationFrame(() => input.focus());
    this.pendingComposerFocus = false;
  }
}
