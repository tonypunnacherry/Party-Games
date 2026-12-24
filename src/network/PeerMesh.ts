import Peer from 'simple-peer';
import type { Instance as SimplePeer, Options as PeerOptions, SignalData } from 'simple-peer';
import type { IMeshTransport, PeerStatus, SignalPayload } from './types';

export type PeerFactory = (options: PeerOptions) => SimplePeer;

export interface PeerMeshOptions {
  role: 'host' | 'peer';
  iceServers?: RTCIceServer[];
  maxPeers?: number;
  iceCompleteTimeoutMs?: number;
  createPeer?: PeerFactory;
}

type Listener<T> = (value: T) => void;

const defaultPeerFactory: PeerFactory = (options) => new Peer(options);

export class PeerMesh implements IMeshTransport {
  private readonly peers = new Map<string, SimplePeer>();
  private readonly pendingSignals = new Set<(error: Error) => void>();
  private readonly messageListeners = new Set<(peerId: string, message: unknown) => void>();
  private readonly statusListeners = new Set<Listener<PeerStatus>>();
  private readonly role: PeerMeshOptions['role'];
  private readonly iceServers: RTCIceServer[];
  private readonly maxPeers: number;
  private readonly iceCompleteTimeoutMs: number;
  private readonly createPeer: PeerFactory;

  constructor(options: PeerMeshOptions) {
    this.role = options.role;
    this.iceServers = options.iceServers ?? [];
    this.maxPeers = options.maxPeers ?? 9;
    this.iceCompleteTimeoutMs = options.iceCompleteTimeoutMs ?? 1500;
    this.createPeer = options.createPeer ?? defaultPeerFactory;
  }

  async createOffer(peerId: string): Promise<SignalPayload> {
    if (this.role !== 'host') throw new Error('Only the host can create a pairing offer.');
    const peer = this.addPeer(peerId, true);
    return this.waitForSignal(peer, 'offer', peerId);
  }

  async acceptOffer(payload: SignalPayload): Promise<SignalPayload> {
    if (this.role !== 'peer') throw new Error('Only a joining player can accept a pairing offer.');
    if (payload.kind !== 'offer') throw new Error('Expected a host offer.');
    const peerId = payload.peerId;
    const peer = this.addPeer(peerId, false);
    const answerPromise = this.waitForSignal(peer, 'answer', peerId);
    peer.signal(payload.signal);
    return answerPromise;
  }

  acceptAnswer(payload: SignalPayload): void {
    if (this.role !== 'host') throw new Error('Only the host can accept a pairing answer.');
    if (payload.kind !== 'answer') throw new Error('Expected a player answer.');
    const peer = this.peers.get(payload.peerId);
    if (!peer) throw new Error(`No pending offer for ${payload.peerId}.`);
    peer.signal(payload.signal);
  }

  send(peerId: string, message: unknown): void {
    const peer = this.peers.get(peerId);
    if (!peer?.connected) throw new Error(`Player ${peerId} is not connected.`);
    peer.send(JSON.stringify(message));
  }

  broadcast(message: unknown): void {
    const serialized = JSON.stringify(message);
    for (const peer of this.peers.values()) {
      if (peer.connected) peer.send(serialized);
    }
  }

  onMessage(listener: (peerId: string, message: unknown) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onPeerStatus(listener: Listener<PeerStatus>): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close(): void {
    for (const cancel of this.pendingSignals) cancel(new Error('Pairing was cancelled.'));
    for (const peer of this.peers.values()) peer.destroy();
    this.peers.clear();
  }

  cancelPeer(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    peer.destroy();
    this.emitStatus({ peerId, connected: false });
  }

  private addPeer(peerId: string, initiator: boolean): SimplePeer {
    if (this.peers.has(peerId)) throw new Error(`A connection for ${peerId} already exists.`);
    if (this.peers.size >= this.maxPeers) throw new Error(`This room is full (maximum ${this.maxPeers + 1} devices).`);
    const peer = this.createPeer({
      initiator,
      trickle: false,
      allowHalfTrickle: false,
      iceCompleteTimeout: this.iceCompleteTimeoutMs,
      config: { iceServers: this.iceServers },
    });
    this.peers.set(peerId, peer);
    peer.on('data', (data) => {
      let message: unknown;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      for (const listener of this.messageListeners) listener(peerId, message);
    });
    peer.on('connect', () => this.emitStatus({ peerId, connected: true }));
    peer.on('close', () => {
      if (this.peers.get(peerId) === peer) this.peers.delete(peerId);
      this.emitStatus({ peerId, connected: false });
    });
    peer.on('error', () => {
      if (this.peers.get(peerId) === peer) this.peers.delete(peerId);
      this.emitStatus({ peerId, connected: false });
    });
    return peer;
  }

  private waitForSignal(
    peer: SimplePeer,
    kind: SignalPayload['kind'],
    peerId: string,
  ): Promise<SignalPayload> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timeout: ReturnType<typeof setTimeout>;
      const cleanup = () => {
        clearTimeout(timeout);
        this.pendingSignals.delete(cancel);
        peer.removeListener('signal', onSignal);
        peer.removeListener('error', onError);
      };
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback();
      };
      const onSignal = (signal: SignalData) => finish(() => {
        resolve({ version: 1, kind, peerId, signal });
      });
      const onError = (error: Error) => finish(() => {
        this.peers.delete(peerId);
        reject(error);
      });
      const cancel = (error: Error) => finish(() => reject(error));
      timeout = setTimeout(() => {
        const error = new Error('WebRTC signal gathering timed out. Try again on the same hotspot.');
        cancel(error);
        this.peers.delete(peerId);
        peer.destroy();
      }, this.iceCompleteTimeoutMs + 500);
      this.pendingSignals.add(cancel);
      peer.once('signal', onSignal);
      peer.once('error', onError);
    });
  }

  private emitStatus(status: PeerStatus): void {
    for (const listener of this.statusListeners) listener(status);
  }
}
