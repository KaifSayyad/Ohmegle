import { CommonModule, DatePipe, NgClass } from '@angular/common';
import { Component, Input } from '@angular/core';
import { ChatEntry } from '../../models/chat.types';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [CommonModule, NgClass, DatePipe],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.css'
})
export class ChatBubbleComponent {
  @Input({ required: true }) entry!: ChatEntry;
  @Input() showMeta = false;
}
