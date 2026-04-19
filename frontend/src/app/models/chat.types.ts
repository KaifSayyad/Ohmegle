export type ConnectionState = 'offline' | 'connecting' | 'queued' | 'matched';

export type ChatRole = 'system' | 'you' | 'partner' | 'error';

export interface ChatEntry {
  role: ChatRole;
  text: string;
  timestamp: Date;
}
