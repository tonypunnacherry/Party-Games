import type { SignalData } from 'simple-peer';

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
}

export interface IMeshTransport {
  send(peerId: string, message: unknown): void;
  broadcast(message: unknown): void;
  onMessage(listener: (peerId: string, message: unknown) => void): () => void;
  onPeerStatus(listener: (status: PeerStatus) => void): () => void;
  close(): void;
}
