import type { SignalData } from 'simple-peer';

export type ConnectionKind = 'checking' | 'offline-hotspot' | 'same-wifi' | 'across-wifi' | 'unknown';

export interface ConnectionInfo {
  kind: ConnectionKind;
  detail?: string;
}

export interface SignalPayload {
  version: 1;
  kind: 'offer' | 'answer';
  peerId: string;
  playerToken?: string;
  signal: SignalData;
}

export interface PeerStatus {
  peerId: string;
  connected: boolean;
  error?: string;
  connectionInfo?: ConnectionInfo;
}

export function isConnectionInfo(value: unknown): value is ConnectionInfo {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  return (
    value.kind === 'checking' ||
    value.kind === 'offline-hotspot' ||
    value.kind === 'same-wifi' ||
    value.kind === 'across-wifi' ||
    value.kind === 'unknown'
  ) && (!('detail' in value) || typeof value.detail === 'string');
}

export interface IMeshTransport {
  send(peerId: string, message: unknown): void;
  broadcast(message: unknown): void;
  onMessage(listener: (peerId: string, message: unknown) => void): () => void;
  onPeerStatus(listener: (status: PeerStatus) => void): () => void;
  close(): void;
}
