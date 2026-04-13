import { CommonModule } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';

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
export class AppComponent implements OnDestroy {
  title = 'Ohmegle';
  serverUrl = this.buildDefaultUrl();
  mode: 'global' | 'proximity' = 'global';
  lat = 19.076;
  lon = 72.877;
  messageText = '';
  status: ConnectionState = 'offline';
  connectionError = '';
  hasPartner = false;
  locationBusy = false;
  logs: ChatEntry[] = [];

  private ws?: WebSocket;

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
      offline: 'tone-neutral',
      connecting: 'tone-warn',
      queued: 'tone-warn',
      matched: 'tone-success'
    }[this.status];
  }

  get canChat(): boolean {
    return this.status === 'matched' && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  get isConnected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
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

    this.teardown(false);
    this.status = 'connecting';
    this.pushEntry('system', `Connecting to ${this.serverUrl.trim()} …`);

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
    };

    this.ws.onmessage = (event) => this.handleMessage(event.data);

    this.ws.onerror = () => {
      this.connectionError = 'WebSocket error. Verify the backend is reachable.';
      this.pushEntry('error', this.connectionError);
    };

    this.ws.onclose = (event) => {
      this.pushEntry('system', `Disconnected (code ${event.code}${event.reason ? `, ${event.reason}` : ''})`);
      this.status = 'offline';
      this.hasPartner = false;
    };
  }

  disconnect(manual = true): void {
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
    this.messageText = '';
  }

  clearLog(): void {
    this.logs = [];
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
        break;

      case 'matched':
        this.status = 'matched';
        this.hasPartner = true;
        this.pushEntry('system', 'You are matched! Say hi. 👋');
        break;

      case 'partner_disconnected':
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
        break;

      default:
        this.pushEntry('system', JSON.stringify(data));
    }
  }

  private pushEntry(role: ChatRole, text: string): void {
    const next = [...this.logs.slice(-48), { role, text, timestamp: new Date() }];
    this.logs = next;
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
  }

  private buildDefaultUrl(): string {
    const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const wsProtocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return isLocal ? 'ws://localhost:3000' : `${wsProtocol}://${window.location.host}/ws`;
  }
}
