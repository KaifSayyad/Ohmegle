import { CommonModule } from '@angular/common';
import { Component, ElementRef, inject, OnDestroy, OnInit, ViewChild, AfterViewInit, AfterViewChecked, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PostHogService } from './services/posthog.service';
import { environment } from '../environments/environment';

type ConnectionState = 'offline' | 'connecting' | 'queued' | 'matched';

type ChatRole = 'system' | 'you' | 'partner' | 'error';

interface ChatEntry {
  role: ChatRole;
  text: string;
  timestamp: Date;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy, AfterViewInit, AfterViewChecked {
  title = 'Ohmegle!';
  serverUrl = this.buildDefaultUrl();
  mode: 'global' | 'proximity' = 'global';
  modeSelection: 'global' | 'proximity' = 'global';
  modeDialogOpen = false;
  lat = 19.076;
  lon = 72.877;
  messageText = '';
  status: ConnectionState = 'offline';
  connectionError = '';
  hasPartner = false;
  locationBusy = false;
  logs: ChatEntry[] = [];

  @ViewChild('chatFeed') chatFeed?: ElementRef<HTMLDivElement>;
  @ViewChild('messageInput') messageInput?: ElementRef<HTMLInputElement>;
  @ViewChild('modePopover') modePopover?: ElementRef<HTMLDivElement>;
  @ViewChild('modeTrigger') modeTrigger?: ElementRef<HTMLButtonElement>;

  private readonly posthogService = inject(PostHogService);

  private ws?: WebSocket;
  private sessionId: string = typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  private matchStartedAt: number | null = null;
  private lastRenderedLogCount = 0;
  private pendingScroll = true;
  private pendingComposerFocus = true;

  ngOnInit(): void {
    this.posthogService.init(environment.posthogKey, {
      api_host: environment.posthogHost,
      capture_exceptions: true,
    });
    this.capture('page_view', {
      page_path: window.location.pathname,
      page_title: document.title,
      page_location: window.location.href
    });
  }

  ngAfterViewInit(): void {
    this.requestScrollToBottom();
    this.flushUiQueues();
  }

  ngAfterViewChecked(): void {
    this.flushUiQueues();
  }

  ngOnDestroy(): void {
    this.teardown(false);
  }

  get statusLabel(): string {
    switch (this.status) {
      case 'connecting':
        return 'Connecting';
      case 'queued':
        return this.hasPartner ? 'Re-queueing' : 'In queue';
      case 'matched':
        return 'Matched';
      default:
        return 'Offline';
    }
  }

  get statusTone(): string {
    return {
      offline: 'tone-offline',
      connecting: 'tone-queue',
      queued: 'tone-queue',
      matched: 'tone-online'
    }[this.status];
  }

  get statusTitle(): string {
    if (this.status === 'matched') {
      return 'Connected';
    }
    if (this.status === 'queued' || this.status === 'connecting') {
      return 'In queue';
    }
    return 'Offline';
  }

  get canChat(): boolean {
    return this.status === 'matched' && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  get isConnected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  isRoleBoundary(index: number, role: ChatRole): boolean {
    const next = this.logs[index + 1];
    return !next || next.role !== role;
  }

  private capture(event: string, properties: Record<string, unknown> = {}): void {
    // PostHog
    this.posthogService.posthog.capture(event, { session_id: this.sessionId, ...properties });

    // Google Analytics
    const gtag = (window as any).gtag as ((...args: any[]) => void) | undefined;
    if (!gtag) {
      return;
    }

    const normalizedEvent = this.normalizeEventName(event);
    const params = this.normalizeParams({ sessionId: this.sessionId, ...properties });

    gtag('event', normalizedEvent, params);
  }

  private normalizeEventName(name: string): string {
    return (
      name
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'event'
    );
  }

  private normalizeParams(properties: Record<string, unknown>): Record<string, unknown> {
    const normalized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(properties)) {
      if (value === undefined || value === null) {
        continue;
      }
      if (typeof value === 'object') {
        continue;
      }

      const normalizedKey = key
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^a-z0-9_]/gi, '_')
        .replace(/^_+|_+$/g, '')
        .toLowerCase();

      if (!normalizedKey) {
        continue;
      }

      normalized[normalizedKey] = value;
    }

    return normalized;
  }

  private finalizeMatch(reason: string): void {
    if (!this.matchStartedAt) {
      return;
    }
    const durationMs = Date.now() - this.matchStartedAt;
    this.capture('match_duration', { reason, durationMs, mode: this.mode });
    this.matchStartedAt = null;
  }

  toggleModeDialog(event?: Event): void {
    event?.stopPropagation();
    if (this.status === 'connecting' || this.isConnected) {
      return;
    }
    if (this.modeDialogOpen) {
      this.closeModeDialog();
      return;
    }
    this.modeSelection = this.mode;
    this.modeDialogOpen = true;
  }

  closeModeDialog(): void {
    this.modeDialogOpen = false;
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

  confirmModeSelection(): void {
    this.mode = this.modeSelection;
    this.connectionError = '';
    this.connect();
    if (!this.connectionError) {
      this.modeDialogOpen = false;
    }
  }

  connect(): void {
    this.connectionError = '';

    if (!this.serverUrl.trim()) {
      this.connectionError = 'Enter the WebSocket URL for your Ohmegle backend.';
      return;
    }

    if (this.mode === 'proximity' && (Number.isNaN(this.lat) || Number.isNaN(this.lon))) {
      this.connectionError = 'Latitude and longitude are required for proximity mode.';
      return;
    }

    this.capture('connect_attempt', { mode: this.mode, url: this.serverUrl.trim() });
    this.teardown(false);
    this.status = 'connecting';
    this.pushEntry('system', 'Connecting…');

    try {
      this.ws = new WebSocket(this.serverUrl.trim());
    } catch (err) {
      this.connectionError = 'Could not create a WebSocket. Check the URL.';
      this.pushEntry('error', this.connectionError);
      this.status = 'offline';
      return;
    }

    this.ws.onopen = () => {
      const payload =
        this.mode === 'proximity'
          ? { type: 'join', mode: 'proximity', lat: this.lat, lon: this.lon }
          : { type: 'join', mode: 'global' };

      this.ws?.send(JSON.stringify(payload));
      this.status = 'queued';
      this.hasPartner = false;
      this.pushEntry('system', `Joined the ${this.mode} queue`);
      this.capture('connect_success', { mode: this.mode });
    };

    this.ws.onmessage = (event) => this.handleMessage(event.data);

    this.ws.onerror = () => {
      this.connectionError = 'WebSocket error. Verify the backend is reachable.';
      this.pushEntry('error', this.connectionError);
      this.capture('connect_error', { mode: this.mode });
    };

    this.ws.onclose = (event) => {
      this.finalizeMatch('socket_closed');
      this.capture('connection_closed', {
        code: event.code,
        reason: event.reason || 'closed',
        wasClean: event.wasClean
      });
      this.pushEntry('system', 'Disconnected from chat.');
      this.status = 'offline';
      this.hasPartner = false;
    };
  }

  disconnect(manual = true): void {
    this.finalizeMatch(manual ? 'manual_disconnect' : 'socket_close');
    this.capture('disconnect', { mode: this.mode, manual });

    if (this.ws) {
      this.ws.close(1000, manual ? 'Client closed the session' : undefined);
    }

    this.status = 'offline';
    this.hasPartner = false;
    this.ws = undefined;
  }

  nextPartner(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    this.finalizeMatch('next_requested');
    this.capture('next_requested', { mode: this.mode, hadPartner: this.hasPartner });
    this.ws.send(JSON.stringify({ type: 'next' }));
    this.status = 'queued';
    this.hasPartner = false;
    this.pushEntry('system', 'Searching for a new partner…');
  }

  sendMessage(): void {
    const text = this.messageText.trim();
    if (!text || !this.canChat || !this.ws) {
      return;
    }

    this.ws.send(JSON.stringify({ type: 'message', text }));
    this.pushEntry('you', text);
    this.capture('message_sent', { length: text.length, mode: this.mode });
    this.messageText = '';
    this.requestComposerFocus();
  }

  useDeviceLocation(): void {
    if (!navigator.geolocation) {
      this.connectionError = 'Geolocation is not available in this browser.';
      return;
    }

    this.locationBusy = true;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.lat = Number(position.coords.latitude.toFixed(5));
        this.lon = Number(position.coords.longitude.toFixed(5));
        this.locationBusy = false;
      },
      (err) => {
        this.connectionError = err.message || 'Could not read your location.';
        this.locationBusy = false;
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }

  private handleMessage(raw: string): void {
    let data: any = raw;

    try {
      data = JSON.parse(raw);
    } catch {
      this.pushEntry('system', raw);
      return;
    }

    switch (data.type) {
      case 'waiting':
        this.status = 'queued';
        this.hasPartner = false;
        this.pushEntry('system', 'In queue – waiting for a partner…');
        this.capture('waiting', { mode: this.mode });
        break;

      case 'matched':
        this.status = 'matched';
        this.hasPartner = true;
        this.matchStartedAt = Date.now();
        this.capture('matched', { mode: this.mode });
        this.pushEntry('system', 'You are matched! Say hi. 👋');
        this.requestComposerFocus();
        break;

      case 'partner_disconnected':
        this.finalizeMatch('partner_disconnected');
        this.capture('partner_disconnected', { mode: this.mode });
        this.status = 'queued';
        this.hasPartner = false;
        this.pushEntry('system', 'Partner disconnected. Back to the queue.');
        break;

      case 'message':
        this.pushEntry('partner', data.text || '');
        break;

      case 'error':
        this.connectionError = data.message || 'Unknown error from server.';
        this.pushEntry('error', this.connectionError);
        this.capture('server_error', { mode: this.mode, message: this.connectionError });
        break;

      default:
        this.pushEntry('system', JSON.stringify(data));
    }
  }

  private pushEntry(role: ChatRole, text: string): void {
    const next = [...this.logs.slice(-48), { role, text, timestamp: new Date() }];
    this.logs = next;
    this.requestScrollToBottom();
  }

  private teardown(manual = true): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close(manual ? 1000 : undefined);
      } catch {
        // ignore close errors
      }
    }

    this.ws = undefined;
    this.status = 'offline';
    this.hasPartner = false;
    this.matchStartedAt = null;
  }

  private buildDefaultUrl(): string {
    const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (isLocal) {
      return 'ws://localhost:3000';
    }

    return 'wss://ohmegle.in/chat';
  }

  private requestScrollToBottom(): void {
    this.pendingScroll = true;
  }

  private requestComposerFocus(): void {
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
      this.messageInput?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'end' });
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
